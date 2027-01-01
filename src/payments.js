import { createHash, randomUUID } from 'node:crypto';
import { Worker } from 'node:worker_threads';
import { sqliteQueries } from './sqlite-queries.js';
import { MIN_PAYMENT_MICROS } from '../public/money.js';

const reject = (status, message) => {
  throw Object.assign(new Error(message), { status });
};
export function paymentService(db, onSqliteError, notify, sendReminder) {
  const { get, all, run, exec } = sqliteQueries(db, onSqliteError);
  let cached;
  const snapshot = () => {
    const players = all('SELECT id,name,title,title_color,zelle,version FROM players ORDER BY id');
    const earnings = all(
      `SELECT r.player_id,r.points,s.multiplier_units,s.id,s.version,r.version AS result_version
      FROM results r JOIN sessions s ON s.id=r.session_id
      WHERE s.status='settled' AND s.deleted_at IS NULL AND r.deleted=0 ORDER BY s.id,r.player_id`,
    );
    const records = all('SELECT * FROM payments ORDER BY created_at DESC,id DESC');
    const revision = createHash('sha256')
      .update(JSON.stringify([players, earnings, records]))
      .digest('hex');
    const balances = new Map(players.map((p) => [p.id, { id: p.id, earned: 0n, remaining: 0n }]));
    for (const r of earnings) {
      const value = BigInt(r.points) * BigInt(r.multiplier_units);
      const p = balances.get(r.player_id);
      p.earned += value;
      p.remaining += value;
    }
    for (const record of records.filter((p) => !p.voided_at)) {
      const amount = BigInt(record.amount_micros);
      balances.get(record.payer_id).remaining += amount;
      balances.get(record.payee_id).remaining -= amount;
    }
    return { revision, players, records, balances: [...balances.values()] };
  };
  const balanceKey = (data) =>
    createHash('sha256')
      .update(
        JSON.stringify(
          data.balances
            .filter((p) => p.remaining !== 0n)
            .map((p) => [p.id, p.remaining.toString()]),
        ),
      )
      .digest('hex');
  const savePlan = (data, transfers) => {
    run(
      `INSERT INTO payment_plan(id,balance_key,transfers) VALUES (1,?,?)
      ON CONFLICT(id) DO UPDATE SET balance_key=excluded.balance_key,transfers=excluded.transfers`,
      balanceKey(data),
      JSON.stringify(transfers),
    );
  };
  const planFor = (data) => {
    const key = balanceKey(data);
    const saved = get('SELECT balance_key,transfers FROM payment_plan WHERE id=1');
    if (saved?.balance_key === key) return Promise.resolve(JSON.parse(saved.transfers));
    if (cached?.key === key) return cached.task;
    const task = new Promise((resolve, reject) => {
      const worker = new Worker(new URL('./payment-plan.js', import.meta.url), {
        workerData: data.balances.map((p) => ({ id: p.id, amount: p.remaining.toString() })),
        resourceLimits: { maxOldGenerationSizeMb: 128 },
      });
      let received = false;
      worker.once('message', (value) => {
        received = true;
        try {
          // A worker must never overwrite a newer plan after another request pays.
          if (balanceKey(snapshot()) === key) savePlan(data, value);
          resolve(value);
        } catch (error) {
          reject(error);
        }
      });
      worker.once('error', () =>
        reject(Object.assign(new Error('付款方案計算失敗，請稍後重試。'), { status: 503 })),
      );
      worker.once('exit', (code) => {
        if (!received)
          reject(Object.assign(new Error('付款方案計算失敗，請稍後重試。'), { status: 503 }));
      });
    });
    cached = { key, task };
    task.catch(() => {
      if (cached?.task === task) cached = null;
    });
    return task;
  };
  const view = async () => {
    const data = snapshot();
    const transfers = await planFor(data);
    return {
      ...data,
      balances: data.balances.map((p) => ({
        id: p.id,
        earnedMicros: p.earned.toString(),
        remainingMicros: p.remaining.toString(),
      })),
      transfers: transfers.map((transfer) => ({
        ...transfer,
        reminderAfter:
          (get(
            'SELECT sent_at FROM payment_reminders WHERE payer_id=? AND payee_id=?',
            transfer.payerId,
            transfer.payeeId,
          )?.sent_at || 0) + 86400000,
      })),
    };
  };
  const remind = async (body, actor) => {
    if (!actor || actor !== body.payeeId) reject(403, '只有收款人可以發送付款提醒。');
    const data = snapshot();
    const transfers = await planFor(data);
    exec('BEGIN IMMEDIATE');
    try {
      if (snapshot().revision !== data.revision || body.revision !== data.revision)
        reject(409, '付款方案已更新，請重新確認後再提醒。');
      const transfer = transfers.find(
        (p) =>
          p.payerId === body.payerId &&
          p.payeeId === body.payeeId &&
          p.amountMicros === body.amountMicros,
      );
      if (!transfer) reject(409, '此付款已不在目前方案中，請重新整理。');
      if (BigInt(transfer.amountMicros) < MIN_PAYMENT_MICROS)
        reject(400, '每筆付款至少需 $1.00，較小餘額請累計後再結清。');
      const now = Date.now();
      const previous = get(
        'SELECT sent_at FROM payment_reminders WHERE payer_id=? AND payee_id=?',
        body.payerId,
        actor,
      );
      if (previous && previous.sent_at + 86400000 > now)
        reject(429, '24 小時內已提醒過這位付款人。');
      sendReminder(body.payerId, actor, transfer.amountMicros);
      run(
        'INSERT INTO payment_reminders VALUES (?,?,?) ON CONFLICT(payer_id,payee_id) DO UPDATE SET sent_at=excluded.sent_at',
        body.payerId,
        actor,
        now,
      );
      exec('COMMIT');
      return { ok: true, reminderAfter: now + 86400000 };
    } catch (error) {
      exec('ROLLBACK');
      throw error;
    }
  };
  const mark = async (body, actor, isAdmin, manual = false) => {
    if (manual && !isAdmin) reject(403, '需要管理員權限。');
    if (!actor && !isAdmin) reject(400, '請先選擇玩家。');
    if (typeof body.requestId !== 'string' || !/^[a-zA-Z0-9-]{16,80}$/.test(body.requestId))
      reject(400, '付款確認編號無效。');
    const actualAmountMicros =
      !manual && body.actualAmountMicros !== undefined
        ? body.actualAmountMicros
        : body.amountMicros;
    if (
      !manual &&
      body.actualAmountMicros !== undefined &&
      (typeof actualAmountMicros !== 'string' ||
        !/^[1-9]\d{0,23}$/.test(actualAmountMicros) ||
        BigInt(actualAmountMicros) % 10000n !== 0n)
    )
      reject(400, '請輸入大於零的美元金額（最多兩位小數）。');
    const data = snapshot();
    const transfers = manual ? [] : await planFor(data);
    exec('BEGIN IMMEDIATE');
    try {
      const existing = get('SELECT * FROM payments WHERE request_id=?', body.requestId);
      if (existing) {
        if (
          existing.payer_id !== body.payerId ||
          existing.payee_id !== body.payeeId ||
          existing.amount_micros !== actualAmountMicros ||
          existing.voided_at
        )
          reject(409, '付款確認已變更，請重新整理。');
        if (!isAdmin && actor !== existing.payer_id && actor !== existing.payee_id)
          reject(403, '只有付款人、收款人或管理員可以標記為已付款。');
        exec('COMMIT');
        return { ok: true, alreadyRecorded: true };
      }
      if (snapshot().revision !== data.revision || body.revision !== data.revision)
        reject(409, '付款方案已更新，請確認最新金額後再標記。');
      const transfer = manual
        ? {
            payerId: body.payerId,
            payeeId: body.payeeId,
            amountMicros: body.amountMicros,
          }
        : transfers.find(
            (p) =>
              p.payerId === body.payerId &&
              p.payeeId === body.payeeId &&
              p.amountMicros === body.amountMicros,
          );
      if (
        manual &&
        (!data.players.some((p) => p.id === body.payerId) ||
          !data.players.some((p) => p.id === body.payeeId) ||
          body.payerId === body.payeeId ||
          typeof body.amountMicros !== 'string' ||
          !/^[1-9]\d{0,23}$/.test(body.amountMicros) ||
          BigInt(body.amountMicros) % 10000n !== 0n)
      )
        reject(400, '請選擇不同的付款人與收款人，並輸入大於零的美元金額（最多兩位小數）。');
      if (!transfer) reject(409, '此付款已不在目前方案中，請重新整理。');
      if (!isAdmin && actor !== transfer.payerId && actor !== transfer.payeeId)
        reject(403, '只有付款人、收款人或管理員可以標記為已付款。');
      if (BigInt(actualAmountMicros) < MIN_PAYMENT_MICROS)
        reject(400, '每筆付款至少需 $1.00，較小餘額請累計後再結清。');
      run(
        'INSERT INTO payments(id,request_id,payer_id,payee_id,amount_micros,created_by) VALUES (?,?,?,?,?,?)',
        randomUUID(),
        body.requestId,
        transfer.payerId,
        transfer.payeeId,
        actualAmountMicros,
        actor || null,
      );
      if (!manual && BigInt(actualAmountMicros) <= BigInt(transfer.amountMicros)) {
        const remaining = BigInt(transfer.amountMicros) - BigInt(actualAmountMicros);
        savePlan(
          snapshot(),
          transfers.flatMap((p) =>
            p !== transfer ? [p] : remaining ? [{ ...p, amountMicros: remaining.toString() }] : [],
          ),
        );
      }
      notify?.({ ...transfer, amountMicros: actualAmountMicros }, actor);
      exec('COMMIT');
      return { ok: true };
    } catch (error) {
      exec('ROLLBACK');
      throw error;
    }
  };
  const voidPayment = (body, actor, isAdmin) => {
    if (!isAdmin) reject(403, '需要管理員權限。');
    if (typeof body.paymentId !== 'string') reject(400, '付款紀錄編號無效。');
    exec('BEGIN IMMEDIATE');
    try {
      const record = get('SELECT * FROM payments WHERE id=?', body.paymentId);
      if (!record) reject(404, '找不到付款紀錄。');
      if (!record.voided_at) {
        if (body.revision !== snapshot().revision)
          reject(409, '付款資料已更新，請重新整理後再試。');
        run(
          'UPDATE payments SET voided_at=CURRENT_TIMESTAMP,voided_by=? WHERE id=?',
          actor || null,
          record.id,
        );
        notify?.({ payerId: record.payer_id, payeeId: record.payee_id }, actor, true);
      }
      exec('COMMIT');
      return { ok: true };
    } catch (error) {
      exec('ROLLBACK');
      throw error;
    }
  };
  return { view, mark, voidPayment, remind };
}
