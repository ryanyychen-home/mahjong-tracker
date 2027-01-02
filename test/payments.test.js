import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { minimumTransfers } from '../src/payment-plan.js';
import { createApp } from '../src/server.js';
import { paymentService } from '../src/payments.js';
import { renderPayments, paymentReminderLabel } from '../public/payments-ui.js';

function stablePlanFixture(t, values = [2, 4, -6, -6, -3, 2, 7]) {
  const app = createApp({ dbPath: ':memory:', password: 'stable-payment-test', push: null });
  t.after(() => app.db.close());
  app.db.exec(
    "INSERT INTO sessions(id,date,status,total_rounds,finalized) VALUES ('stable','2026-12-31','settled',1,1)",
  );
  values.forEach((value, i) => {
    app.db.prepare('INSERT INTO players(id,name) VALUES (?,?)').run(String(i), `Player ${i}`);
    app.db
      .prepare("INSERT INTO participation(session_id,player_id) VALUES ('stable',?)")
      .run(String(i));
    app.db
      .prepare("INSERT INTO results(session_id,player_id,points,rounds) VALUES ('stable',?,?,1)")
      .run(String(i), value * 400);
  });
  return { db: app.db, service: () => paymentService(app.db) };
}

const arrangements = (view) =>
  view.transfers.map(({ payerId, payeeId, amountMicros }) => ({ payerId, payeeId, amountMicros }));

test('completing any suggested payment preserves every other arrangement, including fresh service instances', async (t) => {
  for (let first = 0; first < 5; first++) {
    const f = stablePlanFixture(t);
    let service = f.service();
    let view = await service.view();
    const pending = arrangements(view);
    // This balance set previously reassigned two other recipients after paying 3 -> 6.
    assert.equal(pending.length, 5);
    const scores = JSON.stringify(f.db.prepare('SELECT * FROM results').all());
    const order = [pending[first], ...pending.filter((_, i) => i !== first)];
    for (const transfer of order) {
      const before = view.balances;
      await service.mark(
        { ...transfer, revision: view.revision, requestId: randomUUID() },
        transfer.payerId,
        false,
      );
      pending.splice(pending.indexOf(transfer), 1);
      service = f.service();
      view = await service.view();
      assert.deepEqual(arrangements(view), pending);
      for (const player of before) {
        const change =
          player.id === transfer.payerId
            ? BigInt(transfer.amountMicros)
            : player.id === transfer.payeeId
              ? -BigInt(transfer.amountMicros)
              : 0n;
        assert.equal(
          BigInt(view.balances.find((p) => p.id === player.id).remainingMicros),
          BigInt(player.remainingMicros) + change,
        );
      }
    }
    assert.ok(view.balances.every((p) => p.remainingMicros === '0'));
    assert.equal(JSON.stringify(f.db.prepare('SELECT * FROM results').all()), scores);
  }
});

test('partial payments reduce only their arrangement and failed persistence rolls back the ledger', async (t) => {
  const f = stablePlanFixture(t);
  const service = f.service();
  const before = await service.view();
  const pending = arrangements(before);
  const transfer = pending.find((p) => p.payerId === '3' && p.payeeId === '6');
  const request = {
    ...transfer,
    revision: before.revision,
    requestId: randomUUID(),
    actualAmountMicros: '1000000',
  };
  f.db.exec(
    "CREATE TRIGGER fail_plan BEFORE UPDATE ON payment_plan BEGIN SELECT RAISE(ABORT,'Plan failed'); END",
  );
  await assert.rejects(service.mark(request, transfer.payeeId, false), /Plan failed/);
  assert.deepEqual(await service.view(), before);
  f.db.exec('DROP TRIGGER fail_plan');
  await service.mark(request, transfer.payeeId, false);
  transfer.amountMicros = '3000000';
  assert.deepEqual(arrangements(await f.service().view()), pending);
});

test('payments below one dollar cannot be completed, manually recorded or reminded and remain visible', async (t) => {
  const f = stablePlanFixture(t, [-0.5, 0.5]);
  const service = f.service();
  const before = await service.view();
  const transfer = arrangements(before)[0];
  const request = { ...transfer, revision: before.revision, requestId: randomUUID() };
  await assert.rejects(service.mark(request, transfer.payerId, false), /至少需 \$1.00/);
  await assert.rejects(service.mark(request, null, true, true), /至少需 \$1.00/);
  await assert.rejects(service.remind(request, transfer.payeeId), /至少需 \$1.00/);
  assert.deepEqual(await service.view(), before);
  const html = renderPayments(
    before,
    { playerId: transfer.payeeId, admin: true },
    { view: 'plan' },
  );
  assert.doesNotMatch(html, /未滿 \$1，保留餘額/);
  assert.doesNotMatch(html, /data-action="(?:mark-payment|remind-payment)"/);
  // Editing a larger suggestion below the minimum is also rejected; exactly $1 works.
  const larger = stablePlanFixture(t, [-2, 2]);
  const plan = await larger.service().view();
  const payment = { ...plan.transfers[0], revision: plan.revision, requestId: randomUUID() };
  for (const amount of ['10000', '500000', '990000'])
    await assert.rejects(
      larger.service().mark({ ...payment, actualAmountMicros: amount }, '0', false),
      /至少需 \$1.00/,
    );
  await larger.service().mark({ ...payment, actualAmountMicros: '1000000' }, '0', false);
  assert.equal((await larger.service().view()).records.length, 1);
});

test('payment reminder labels count down and become available at expiry', () => {
  const now = 1000000;
  assert.equal(paymentReminderLabel(now + 61 * 60000, now), '已提醒 · 剩 2 小時');
  assert.equal(paymentReminderLabel(now + 59999, now), '已提醒 · 剩 1 分鐘');
  assert.equal(paymentReminderLabel(now, now), '催款');
  assert.equal(paymentReminderLabel(undefined, now), '催款');
});

test('payments order outstanding USD balances from positive to negative and separate the payment plan', () => {
  const data = {
    players: [
      { id: 'b', name: 'Bob' },
      { id: 'a', name: 'Alice' },
      { id: 'c', name: 'Claire' },
    ],
    balances: [
      { id: 'a', earnedMicros: '-20000000', remainingMicros: '-16750000' },
      { id: 'b', earnedMicros: '20000000', remainingMicros: '16750000' },
      { id: 'c', earnedMicros: '0', remainingMicros: '0' },
    ],
    records: [],
    transfers: [],
  };
  const state = { playerId: 'a', admin: false };
  const html = renderPayments(data, state);
  assert.match(html, /data-payment-view="balances" aria-selected="true"/);
  assert.match(html, /待結金額（USD）/);
  assert.match(html, /我的待結金額/);
  assert.doesNotMatch(html, /我的待付金額|我的待收金額/);
  const rows = [...html.matchAll(/<tr class="[^"]*">(.*?)<\/tr>/g)].map((m) => m[1]);
  assert.match(rows[0], /Bob.*positive" aria-label="待收 \$16.75">\$16.75/);
  assert.match(rows[1], /Alice.*negative" aria-label="待付 −\$16.75">−\$16.75/);
  assert.match(rows[2], /Claire.*neutral" aria-label="已結清 \$0.00">\$0.00/);
  const tables = [...html.matchAll(/<tbody>(.*?)<\/tbody>/g)].map((m) => m[1]);
  assert.equal(tables.length, 2);
  assert.match(tables[0], /Bob.*Alice/);
  assert.doesNotMatch(tables[0], /Claire/);
  assert.match(tables[1], /Claire/);
  assert.doesNotMatch(tables[1], /Alice|Bob/);
  assert.match(
    html,
    /<strong><span class="negative" aria-label="待付 −\$16.75">−\$16.75<\/span><\/strong>/,
  );
  assert.ok(rows.every((row) => (row.match(/<td>/g) || []).length === 1));
  assert.doesNotMatch(html, /付款紀錄|由付款人標記付款狀態|此處只記錄付款狀態/);
  const plan = renderPayments(data, state, { view: 'plan' });
  assert.match(plan, /data-payment-view="plan" aria-selected="true"/);
  assert.match(plan, /付款紀錄/);
  assert.doesNotMatch(plan, /<table>|由付款人標記付款狀態|此處只記錄付款狀態/);
  assert.match(renderPayments({ ...data, players: [], balances: [] }, state), /尚無玩家/);
  assert.match(
    renderPayments(data, state, { view: 'unknown' }),
    /data-payment-view="balances" aria-selected="true"/,
  );
});

test('payment UI only offers payer/recipient/admin actions and hides counters and page headings', () => {
  const data = {
    players: ['a', 'b', 'c', 'd'].map((id) => ({ id, name: id, zelle: '' })),
    records: [],
    balances: [
      { id: 'a', remainingMicros: '-1000000' },
      { id: 'b', remainingMicros: '1000000' },
    ],
    transfers: [
      { payerId: 'a', payeeId: 'b', amountMicros: '1000000' },
      { payerId: 'c', payeeId: 'd', amountMicros: '1000000' },
    ],
  };
  const buttons = (id, admin = false) =>
    (
      renderPayments(data, { playerId: id, admin }, { view: 'plan' }).match(
        /data-action="mark-payment"/g,
      ) || []
    ).length;
  assert.equal(buttons('a'), 1);
  assert.equal(buttons('b'), 1);
  assert.equal(buttons('unrelated'), 0);
  assert.equal(buttons(null), 0);
  assert.equal(buttons('b', true), 2);
  const html = renderPayments(data, { playerId: 'a', admin: false }, { view: 'plan' });
  assert.doesNotMatch(html, /SETTLE UP|refresh-payments|筆待處理|最少付款筆數/);
  assert.ok(html.indexOf('與我有關') < html.indexOf('其他待付款項'));
  assert.doesNotMatch(html, /data-action="record-payment"/);
  assert.match(
    renderPayments(data, { playerId: null, admin: true }, { view: 'plan' }),
    /data-action="record-payment"/,
  );
  data.records.push({
    id: 'cancelled',
    payer_id: 'a',
    payee_id: 'b',
    amount_micros: '987650000',
    voided_at: '2026-12-02 12:00:00',
  });
  const cancelled = renderPayments(data, { playerId: 'a', admin: true }, { view: 'plan' });
  assert.doesNotMatch(cancelled, /987.65|已撤銷|data-payment="cancelled"/);
  assert.match(cancelled, /還沒有已標記的付款紀錄/);
});

function verifyPlan(values) {
  const input = values.map((amount, i) => ({ id: String(i), amount: BigInt(amount).toString() }));
  const plan = minimumTransfers(input),
    left = new Map(input.map((p) => [p.id, BigInt(p.amount)]));
  for (const p of plan) {
    assert.ok(BigInt(input[Number(p.payerId)].amount) < 0n);
    assert.ok(BigInt(input[Number(p.payeeId)].amount) > 0n);
    assert.ok(BigInt(p.amountMicros) > 0n);
    left.set(p.payerId, left.get(p.payerId) + BigInt(p.amountMicros));
    left.set(p.payeeId, left.get(p.payeeId) - BigInt(p.amountMicros));
  }
  assert.ok([...left.values()].every((n) => n === 0n));
  return plan.length;
}
function bruteMinimum(values) {
  const balances = values.filter((v) => v !== 0).slice();
  function visit(i) {
    while (i < balances.length && balances[i] === 0) i++;
    if (i === balances.length) return 0;
    let best = Infinity;
    for (let j = i + 1; j < balances.length; j++)
      if (balances[i] * balances[j] < 0) {
        balances[j] += balances[i];
        best = Math.min(best, 1 + visit(i + 1));
        balances[j] -= balances[i];
      }
    return best;
  }
  return visit(0);
}
test('minimum-transfer solver beats greedy, handles exact large amounts, and agrees with exhaustive search', () => {
  assert.equal(verifyPlan([-5, -4, -3, 7, 5]), 3);
  assert.equal(verifyPlan([0, 0]), 0);
  assert.equal(verifyPlan([-9007199254740993123n, 9007199254740993120n, 3n]), 2);
  let seed = 17;
  for (let sample = 0; sample < 100; sample++) {
    const values = Array.from({ length: 6 }, () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return (seed % 11) - 5;
    });
    values.push(-values.reduce((sum, v) => sum + v, 0));
    assert.equal(verifyPlan(values), bruteMinimum(values));
  }
  const large = [];
  for (let i = 0; i < 7; i++) {
    const n = 10n ** BigInt(i);
    large.push(n, 2n * n, -3n * n);
  }
  assert.equal(verifyPlan(large), 14);
});

test('payment ledger enforces parties, exact current plan, idempotency, concurrency, corrections and score independence', async (t) => {
  const password = 'payments-test-password';
  const { server, db } = createApp({ dbPath: ':memory:', password, secure: false });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    server.close();
    db.close();
  });
  const base = `http://127.0.0.1:${server.address().port}/api/`;
  const client = () => {
    let cookie = '';
    return async (path, body, status = 200) => {
      const r = await fetch(base + path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { cookie, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (r.headers.has('set-cookie')) cookie = r.headers.get('set-cookie').split(';')[0];
      const data = await r.json();
      if (Array.isArray(status)) {
        assert.ok(status.includes(r.status), JSON.stringify(data));
        return { status: r.status, data };
      }
      assert.equal(r.status, status, JSON.stringify(data));
      return data;
    };
  };
  const clients = new Map(),
    ids = [];
  for (let i = 0; i < 6; i++) {
    const call = client();
    await call('players', { name: '付款玩家 ' + i });
    const id = (await call('state')).playerId;
    ids.push(id);
    clients.set(id, call);
  }
  const admin = client(),
    anonymous = client();
  await admin('admin/login', { password });
  db.prepare(
    "INSERT INTO sessions(id,date,status,total_rounds,finalized) VALUES ('paid-test','2026-12-02','settled',1,1)",
  ).run();
  const values = [-5, -4, -3, 7, 5];
  values.forEach((value, i) => {
    db.prepare("INSERT INTO participation(session_id,player_id) VALUES ('paid-test',?)").run(
      ids[i],
    );
    db.prepare(
      "INSERT INTO results(session_id,player_id,points,rounds) VALUES ('paid-test',?,?,1)",
    ).run(ids[i], value * 400);
  });
  const scores = JSON.stringify(db.prepare('SELECT * FROM results ORDER BY player_id').all());
  let view = await anonymous('payments');
  assert.equal(view.transfers.length, 3);
  const first = view.transfers[0],
    body = { ...first, revision: view.revision, requestId: randomUUID() };
  await anonymous('payments/mark', body, 400);
  await clients.get(ids[5])('payments/mark', body, 403);
  await clients.get(first.payeeId)('payments/mark', { ...body, amountMicros: '1' }, 409);
  await clients.get(first.payerId)('payments/mark', { ...body, amountMicros: '1' }, 409);
  // Recipients can record receipt; either party can safely retry the same request.
  await clients.get(first.payeeId)('payments/mark', body);
  assert.equal(db.prepare('SELECT created_by FROM payments').get().created_by, first.payeeId);
  await Promise.all([
    clients.get(first.payerId)('payments/mark', body),
    clients.get(first.payeeId)('payments/mark', body),
  ]);
  await clients.get(ids[5])('payments/mark', body, 403);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM payments').get().n, 1);
  await admin('payments/mark', body);
  await clients.get(first.payerId)('payments/mark', { ...body, requestId: randomUUID() }, 409);
  view = await anonymous('payments');
  let adminMarked = false;
  while (view.transfers.length) {
    const next = view.transfers[0];
    const payer = view.balances.find((p) => p.id === next.payerId),
      payee = view.balances.find((p) => p.id === next.payeeId);
    assert.ok(BigInt(payer.remainingMicros) < 0n);
    assert.ok(BigInt(payee.remainingMicros) > 0n);
    await (adminMarked ? clients.get(next.payerId) : admin)('payments/mark', {
      ...next,
      revision: view.revision,
      requestId: randomUUID(),
    });
    adminMarked = true;
    view = await anonymous('payments');
  }
  assert.equal(view.records.length, 3);
  assert.ok(view.balances.every((p) => p.remainingMicros === '0'));
  assert.equal(
    JSON.stringify(db.prepare('SELECT * FROM results ORDER BY player_id').all()),
    scores,
  );
  const record = view.records[0];
  await clients.get(record.payer_id)(
    'payments/void',
    { paymentId: record.id, revision: view.revision },
    403,
  );
  await clients.get(record.payee_id)(
    'payments/void',
    { paymentId: record.id, revision: view.revision },
    403,
  );
  await admin('payments/void', { paymentId: record.id, revision: view.revision });
  view = await anonymous('payments');
  assert.equal(view.transfers.length, 1);
  assert.equal(view.records.filter((p) => p.voided_at).length, 1);
  const retry = view.transfers[0];
  const race = await Promise.all(
    [1, 2].map(() =>
      clients.get(retry.payerId)(
        'payments/mark',
        {
          ...retry,
          revision: view.revision,
          requestId: randomUUID(),
        },
        [200, 409],
      ),
    ),
  );
  assert.deepEqual(race.map((r) => r.status).sort(), [200, 409]);
  assert.equal(
    JSON.stringify(db.prepare('SELECT * FROM results ORDER BY player_id').all()),
    scores,
  );
  // Actual prior payments can differ from the algorithm's suggested pair/amount.
  const manualBefore = await admin('payments');
  const manual = {
    payerId: ids[0],
    payeeId: ids[3],
    amountMicros: '1250000',
    revision: manualBefore.revision,
    requestId: randomUUID(),
  };
  await anonymous('payments/record', manual, 403);
  await clients.get(ids[0])('payments/record', manual, 403);
  for (const amountMicros of ['0', '-1', '1', '10000', '500000', '990000', '1.25', null])
    await admin('payments/record', { ...manual, amountMicros }, 400);
  await admin('payments/record', { ...manual, payeeId: manual.payerId }, 400);
  await admin('payments/record', { ...manual, payeeId: 'missing' }, 400);
  await Promise.all([admin('payments/record', manual), admin('payments/record', manual)]);
  await admin('payments/record', { ...manual, requestId: randomUUID() }, 409);
  const manualAfter = await admin('payments');
  for (const [id, adjustment] of [
    [ids[0], 1250000n],
    [ids[3], -1250000n],
  ]) {
    assert.equal(
      BigInt(manualAfter.balances.find((p) => p.id === id).remainingMicros),
      BigInt(manualBefore.balances.find((p) => p.id === id).remainingMicros) + adjustment,
    );
  }
  // Either party may confirm the actual amount against a current suggested transfer.
  const suggested = manualAfter.transfers[0];
  const partial = {
    ...suggested,
    actualAmountMicros: '1000000',
    revision: manualAfter.revision,
    requestId: randomUUID(),
  };
  await clients.get(ids[5])('payments/mark', partial, 403);
  for (const actualAmountMicros of ['0', '-1', '1', '10000', '500000', '990000', '1.25', null])
    await clients.get(suggested.payeeId)('payments/mark', { ...partial, actualAmountMicros }, 400);
  await clients.get(suggested.payeeId)(
    'payments/mark',
    { ...partial, amountMicros: '1000000' },
    409,
  );
  await Promise.all([
    clients.get(suggested.payeeId)('payments/mark', partial),
    clients.get(suggested.payerId)('payments/mark', partial),
  ]);
  const afterPartial = await admin('payments');
  assert.equal(
    afterPartial.records.find((p) => p.request_id === partial.requestId).amount_micros,
    '1000000',
  );
  assert.equal(afterPartial.transfers[0].amountMicros, '250000');
  await clients.get(suggested.payeeId)(
    'payments/mark',
    { ...partial, actualAmountMicros: '600000' },
    409,
  );
  const overpaid = {
    ...afterPartial.transfers[0],
    actualAmountMicros: '1250000',
    revision: afterPartial.revision,
    requestId: randomUUID(),
  };
  await clients.get(overpaid.payerId)('payments/mark', overpaid);
  const afterOverpaid = await admin('payments');
  assert.equal(afterOverpaid.transfers[0].payerId, suggested.payeeId);
  assert.equal(afterOverpaid.transfers[0].payeeId, suggested.payerId);
  assert.equal(afterOverpaid.transfers[0].amountMicros, '1000000');
  for (const requestId of [partial.requestId, overpaid.requestId]) {
    const latest = await admin('payments');
    const record = latest.records.find((p) => p.request_id === requestId);
    await admin('payments/void', { paymentId: record.id, revision: latest.revision });
  }
  const recorded = manualAfter.records.find((p) => p.request_id === manual.requestId);
  assert.ok(recorded);
  await admin('payments/void', {
    paymentId: recorded.id,
    revision: (await admin('payments')).revision,
  });
  assert.deepEqual((await admin('payments')).balances, manualBefore.balances);
  assert.equal(
    JSON.stringify(db.prepare('SELECT * FROM results ORDER BY player_id').all()),
    scores,
  );
  // Cosmetic renaming does not reopen settled scores or alter their rankings.
  await clients.get(ids[0])('sessions/paid-test/rename', { title: '越權更名', version: 0 }, 403);
  await admin('sessions/paid-test/rename', { title: 'x'.repeat(101), version: 0 }, 400);
  await admin('sessions/paid-test/rename', { title: '新牌局名稱', version: 0 });
  await admin('sessions/paid-test/rename', { title: '舊版本更名', version: 0 }, 409);
  let renamed = (await admin('state')).sessions[0];
  assert.equal(renamed.title, '新牌局名稱');
  assert.equal(renamed.status, 'settled');
  await clients.get(ids[0])('sessions/paid-test/date', { date: '2026-12-01', version: 1 }, 403);
  for (const date of ['2026-02-30', 'invalid', '', null])
    await admin('sessions/paid-test/date', { date, version: 1 }, 400);
  await admin('sessions/paid-test/date', { date: '2026-12-01', version: 1 });
  await admin('sessions/paid-test/date', { date: '2026-12-02', version: 1 }, 409);
  const dated = (await admin('state')).sessions[0];
  assert.equal(dated.date, '2026-12-01');
  assert.equal(dated.status, 'settled');
  assert.equal(
    JSON.stringify(db.prepare('SELECT * FROM results ORDER BY player_id').all()),
    scores,
  );
  await admin('sessions/paid-test/reopen', { version: 2 });
  await clients.get(ids[0])('sessions/paid-test/settings', { title: '越權更名', version: 3 }, 403);
  await admin('sessions/paid-test/settings', { title: '新牌局名稱', version: 3 });
  await admin('sessions/paid-test/settings', { title: '舊版本更名', version: 3 }, 409);
  assert.equal((await admin('state')).sessions[0].title, '新牌局名稱');
  view = await anonymous('payments');
  assert.notEqual(view.transfers.length, 0);
});
