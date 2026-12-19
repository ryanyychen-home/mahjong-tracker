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
  function publish(recipients, actor, title, body, url) {
    if (!config) return;
    recipients = [...new Set(recipients)].filter(
      (p) =>
        p &&
        p !== actor &&
        get('SELECT enabled FROM notification_preferences WHERE player_id=?', p)?.enabled !== 0,
    );
    if (recipients.length) enqueue({ type: 'publish', recipients, payload: { title, body, url } });
  }
  function sessionChanged(id, action, body, actor) {
    if (!config) return;
    const s = get('SELECT title,date FROM sessions WHERE id=?', id);
    if (!s) return;
    const url = `/sessions/${id}`;
    const label = s.title || s.date;
    if (['add-player', 'join'].includes(action)) {
      publish([action === 'join' ? actor : body.playerId], actor, '已加入牌局', label, url);
    } else if (['result', 'delete-result', 'delete-range-result'].includes(action)) {
      publish(
        [body.playerId || actor],
        actor,
        action === 'result' ? '你的成績已更新' : '你的成績已刪除',
        label,
        url,
      );
    } else if (['settle', 'reopen'].includes(action)) {
      publish(
        all('SELECT player_id FROM participation WHERE session_id=? AND left_at IS NULL', id).map(
          (p) => p.player_id,
        ),
        actor,
        action === 'settle' ? '牌局已結算' : '牌局已重開',
        label,
        url,
      );
    }
  }
  function paymentChanged(record, actor, voided = false) {
    publish(
      [record.payerId, record.payeeId],
      actor,
      voided ? '付款紀錄已撤銷' : '付款紀錄已更新',
      '請至付款與收款查看。',
      '/payments',
    );
  }
  function settings(device) {
    return {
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
  function preference(device, enabled) {
    if (typeof enabled !== 'boolean')
      throw Object.assign(new Error('通知設定無效。'), { status: 400 });
    run(
      'INSERT INTO notification_preferences VALUES (?,?) ON CONFLICT(player_id) DO UPDATE SET enabled=excluded.enabled',
      device.player_id,
      Number(enabled),
    );
    if (!enabled) {
      for (const d of all(
        'SELECT notification_id FROM devices WHERE player_id=? AND notification_id IS NOT NULL',
        device.player_id,
      ))
        unbind(d.notification_id);
    }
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
    unbind,
    publish,
    sessionChanged,
    paymentChanged,
    start,
    stop,
    flush,
  };
}
