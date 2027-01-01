import { formatMoney } from '../public/money.js';
import { notificationDefaults } from '../public/notification-options.js';
import { randomUUID } from 'node:crypto';
import { createPushSender, validateSubscription, webPushTransport } from './push/sender.js';

export function notificationConfig(env = process.env) {
  const remote = env.PUSH_SENDER_URL;
  const publicKey = env.VAPID_PUBLIC_KEY;
  if (!publicKey && !remote && !env.VAPID_PRIVATE_KEY) return null;
  if (
    !publicKey ||
    (!remote && (!env.VAPID_PRIVATE_KEY || !env.VAPID_SUBJECT)) ||
    (remote && !env.PUSH_SENDER_TOKEN)
  )
    throw new Error('Incomplete Web Push configuration');
  return {
    publicKey,
    remote,
    token: env.PUSH_SENDER_TOKEN,
    origin: env.PUBLIC_ORIGIN || 'http://localhost:3000',
    vapid: { publicKey, privateKey: env.VAPID_PRIVATE_KEY, subject: env.VAPID_SUBJECT },
  };
}

// Mahjong owns event selection, preferences, and a transactional outbox. The
// sender contract is identical whether called in-process or through HTTP.
export function createNotifications(db, config) {
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  const get = (sql, ...args) => db.prepare(sql).get(...args);
  const local =
    config && !config.remote
      ? createPushSender({
          db,
          apps: { mahjong: { origin: config.origin } },
          send: config.send || webPushTransport(config.vapid),
        })
      : null;
  // Replay routing changes before accepting new events after a restart or a
  // configuration change. Commands remain idempotent until the outbox is cleared.
  if (local) {
    for (const row of all('SELECT * FROM notification_outbox ORDER BY sequence')) {
      const command = JSON.parse(row.command);
      if (command.type !== 'publish' || row.created > Date.now() - 86400000)
        local.execute('mahjong', command);
    }
  }
  function enqueue(command) {
    if (config || command.type === 'unbind') {
      command = { ...command, id: randomUUID() };
      // Embedded mode applies routing changes within the caller's transaction.
      local?.execute('mahjong', command);
      run(
        'INSERT INTO notification_outbox(command,created) VALUES (?,?)',
        JSON.stringify(command),
        Date.now(),
      );
    }
  }
  function unbind(device) {
    if (
      !get('SELECT notification_enabled FROM devices WHERE notification_id=?', device)
        ?.notification_enabled
    )
      return;
    run('UPDATE devices SET notification_enabled=0 WHERE notification_id=?', device);
    enqueue({ type: 'unbind', device });
  }
  function categories(playerId) {
    const enabled =
      get('SELECT enabled FROM notification_preferences WHERE player_id=?', playerId)?.enabled !==
      0;
    return Object.fromEntries(
      Object.entries(notificationDefaults).map(([key, fallback]) => [
        key,
        enabled &&
          (get(
            'SELECT enabled FROM notification_categories WHERE player_id=? AND category=?',
            playerId,
            key,
          )?.enabled ?? Number(fallback)) !== 0,
      ]),
    );
  }
  function currentRanks() {
    return all(`SELECT r.player_id, RANK() OVER (ORDER BY SUM(r.points) DESC) AS place
      FROM results r JOIN sessions s ON s.id=r.session_id
      JOIN participation p ON p.session_id=r.session_id AND p.player_id=r.player_id
      WHERE r.deleted=0 AND r.rounds>0 AND p.left_at IS NULL AND s.deleted_at IS NULL
        AND s.status IN ('active','settled') GROUP BY r.player_id`);
  }
  for (const row of currentRanks())
    run('INSERT OR IGNORE INTO notification_ranks VALUES (?,?)', row.player_id, row.place);
  function rankingChanged() {
    const ranks = currentRanks();
    for (const row of ranks) {
      const previous = get(
        'SELECT place FROM notification_ranks WHERE player_id=?',
        row.player_id,
      )?.place;
      if (previous && previous !== row.place) {
        const body = `排名${row.place < previous ? '上升' : '下降'} ${Math.abs(previous - row.place)} 名，到第 ${row.place} 名`;
        publish([row.player_id], null, '累積輸贏排名變動', body, '/rankings#total', 'ranking');
      }
    }
    run('DELETE FROM notification_ranks');
    for (const row of ranks)
      run('INSERT INTO notification_ranks VALUES (?,?)', row.player_id, row.place);
  }
  function publish(recipients, actor, title, body, url, category) {
    if (!config) return;
    recipients = [...new Set(recipients)].filter(
      (p) =>
        p &&
        p !== actor &&
        get('SELECT enabled FROM notification_preferences WHERE player_id=?', p)?.enabled !== 0 &&
        (!category || categories(p)[category]),
    );
    if (recipients.length) enqueue({ type: 'publish', recipients, payload: { title, body, url } });
  }
  function sessionChanged(id, action, body, actor) {
    if (action === 'settle') rankingChanged();
    if (!config) return;
    const s = get('SELECT title,date FROM sessions WHERE id=?', id);
    if (!s) return;
    const url = `/sessions/${id}`;
    const label = s.title || s.date;
    if (['add-player', 'join'].includes(action)) {
      publish(
        [action === 'join' ? actor : body.playerId],
        actor,
        '已加入牌局',
        label,
        url,
        'added',
      );
    } else if (['result', 'delete-result', 'delete-range-result'].includes(action)) {
      publish(
        [body.playerId || actor],
        actor,
        action === 'result' ? '你的成績已更新' : '你的成績已刪除',
        label,
        url,
        'results',
      );
    } else if (['settle', 'reopen'].includes(action)) {
      publish(
        all('SELECT id FROM players')
          .filter((p) => {
            const prefs = categories(p.id);
            return (
              prefs.allSessions ||
              (prefs.sessions &&
                get(
                  'SELECT 1 FROM participation WHERE session_id=? AND player_id=? AND left_at IS NULL',
                  id,
                  p.id,
                ))
            );
          })
          .map((p) => p.id),
        actor,
        action === 'settle' ? '牌局已結算' : '牌局已重開',
        label,
        url,
      );
    }
  }
  function paymentChanged(record, actor, voided = false) {
    if (!voided) {
      const payer = get('SELECT name FROM players WHERE id=?', record.payerId)?.name || '付款人';
      const payee = get('SELECT name FROM players WHERE id=?', record.payeeId)?.name || '收款人';
      publish(
        [record.payeeId],
        actor,
        '付款已標記完成',
        `${payer} 的付款已標記完成，請確認收款。`,
        '/payments#plan',
        'payments',
      );
      publish(
        [record.payerId],
        actor,
        '付款已標記完成',
        `給 ${payee} 的付款已標記完成。`,
        '/payments#plan',
        'payments',
      );
      return;
    }
    publish(
      [record.payerId, record.payeeId],
      actor,
      '付款紀錄已撤銷',
      '請至帳本查看。',
      '/payments',
      'payments',
    );
  }
  function settings(device) {
    return {
      categories: categories(device.player_id),
      available: !!config,
      deviceEnabled: !!device.notification_enabled,
      publicKey: config?.publicKey || null,
      enabled:
        get('SELECT enabled FROM notification_preferences WHERE player_id=?', device.player_id)
          ?.enabled !== 0,
    };
  }
  function subscribe(device, subscription) {
    if (!config) throw Object.assign(new Error('推播尚未設定。'), { status: 503 });
    try {
      subscription = validateSubscription(subscription);
    } catch {
      throw Object.assign(new Error('推播訂閱無效。'), { status: 400 });
    }
    run(
      'UPDATE devices SET notification_enabled=1 WHERE notification_id=?',
      device.notification_id,
    );
    enqueue({
      type: 'bind',
      device: device.notification_id,
      recipient: device.player_id,
      subscription,
    });
  }
  function preference(device, category, enabled) {
    if (!Object.hasOwn(notificationDefaults, category) || typeof enabled !== 'boolean')
      throw Object.assign(new Error('通知設定無效。'), { status: 400 });
    // Retain legacy account-wide opt-outs when enabling one specific category.
    if (
      get('SELECT enabled FROM notification_preferences WHERE player_id=?', device.player_id)
        ?.enabled === 0
    ) {
      for (const key of Object.keys(notificationDefaults))
        run(
          'INSERT INTO notification_categories VALUES (?,?,0) ON CONFLICT(player_id,category) DO UPDATE SET enabled=0',
          device.player_id,
          key,
        );
      run('UPDATE notification_preferences SET enabled=1 WHERE player_id=?', device.player_id);
    }
    run(
      'INSERT INTO notification_categories VALUES (?,?,?) ON CONFLICT(player_id,category) DO UPDATE SET enabled=excluded.enabled',
      device.player_id,
      category,
      Number(enabled),
    );
    if (category === 'ranking') {
      const rank = currentRanks().find((p) => p.player_id === device.player_id);
      run('DELETE FROM notification_ranks WHERE player_id=?', device.player_id);
      if (rank) run('INSERT INTO notification_ranks VALUES (?,?)', device.player_id, rank.place);
    }
  }
  function remind(payerId, payeeId, amountMicros) {
    const payerName = get('SELECT name FROM players WHERE id=?', payerId)?.name || '對方';
    if (!config) throw Object.assign(new Error(`${payerName}未開啟推播`), { status: 503 });
    if (!categories(payerId).reminders)
      throw Object.assign(new Error('對方已關閉催款通知。'), { status: 409 });
    if (
      !get(
        'SELECT 1 FROM devices WHERE player_id=? AND notification_enabled=1 AND expires_at>?',
        payerId,
        Date.now(),
      )
    )
      throw Object.assign(new Error(`${payerName}未開啟推播`), { status: 409 });
    const payee = get('SELECT name FROM players WHERE id=?', payeeId);
    publish(
      [payerId],
      payeeId,
      '付款提醒',
      `${payee.name} 提醒你結清 ${formatMoney(amountMicros, false).replace(/^\+/, '')}`,
      '/payments#plan',
      'reminders',
    );
  }
  let timer,
    busy = false,
    stopped = false;
  async function flush() {
    if (!config || busy || stopped) return;
    busy = true;
    try {
      for (const row of all('SELECT * FROM notification_outbox ORDER BY sequence LIMIT 50')) {
        // Expired messages are discarded, but binding commands must always be replayed.
        const command = JSON.parse(row.command);
        if (command.type !== 'publish' || row.created > Date.now() - 86400000) {
          if (local) local.execute('mahjong', command);
          else {
            const response = await fetch(new URL('/v1/commands', config.remote), {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${config.token}`,
              },
              body: row.command,
              signal: AbortSignal.timeout(10000),
              redirect: 'error',
            });
            if (!response.ok) throw new Error('Sender unavailable');
          }
        }
        if (stopped) return;
        run('DELETE FROM notification_outbox WHERE sequence=?', row.sequence);
      }
      if (!stopped) await local?.drain();
    } finally {
      busy = false;
    }
  }
  function start() {
    if (!config || timer) return;
    timer = setInterval(
      () => flush().catch(() => console.error('Notification sender unavailable; queued for retry')),
      2000,
    );
    timer.unref();
  }
  function stop() {
    stopped = true;
    clearInterval(timer);
    local?.stop();
  }
  return {
    settings,
    subscribe,
    preference,
    remind,
    unbind,
    publish,
    sessionChanged,
    paymentChanged,
    start,
    stop,
    flush,
  };
}
