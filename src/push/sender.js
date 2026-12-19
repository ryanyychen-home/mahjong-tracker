import { createHash } from 'node:crypto';
import * as webpush from 'web-push';

const reject = (message) => {
  throw Object.assign(new Error(message), { status: 400 });
};
const id = (value) => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(value);
export function validateSubscription(value) {
  let url;
  try {
    url = new URL(value?.endpoint);
  } catch {
    reject('Invalid push endpoint');
  }
  const host = url.hostname;
  if (
    url.protocol !== 'https:' ||
    url.port ||
    url.username ||
    url.password ||
    url.hash ||
    !(
      host === 'fcm.googleapis.com' ||
      host === 'updates.push.services.mozilla.com' ||
      host.endsWith('.push.services.mozilla.com') ||
      host === 'web.push.apple.com' ||
      host.endsWith('.notify.windows.com')
    )
  )
    reject('Unsupported push endpoint');
  if (
    url.href.length > 2048 ||
    !/^[A-Za-z0-9_-]{87}$/.test(value?.keys?.p256dh) ||
    !/^[A-Za-z0-9_-]{22}$/.test(value?.keys?.auth)
  )
    reject('Invalid subscription keys');
  return { endpoint: url.href, keys: { p256dh: value.keys.p256dh, auth: value.keys.auth } };
}
export function webPushTransport(vapidDetails) {
  if (!vapidDetails) throw new Error('VAPID credentials required');
  webpush.getVapidHeaders(
    'https://web.push.apple.com',
    vapidDetails.subject,
    vapidDetails.publicKey,
    vapidDetails.privateKey,
    'aes128gcm',
  );
  // Per-call credentials, never global: independent apps may use different keys.
  return (subscription, payload, ttl) =>
    webpush.sendNotification(subscription, JSON.stringify(payload), {
      vapidDetails,
      TTL: ttl,
      timeout: 10000,
      urgency: 'normal',
    });
}

// Generic storage only: no Mahjong tables, player objects, cookies, or event rules.
// execute() is the complete contract also exposed by the standalone HTTP service.
export function createPushSender({ db, apps, send, now = Date.now }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS push_bindings (
      app TEXT NOT NULL, device TEXT NOT NULL, recipient TEXT NOT NULL, subscription TEXT NOT NULL,
      generation TEXT NOT NULL, PRIMARY KEY(app,device));
    CREATE UNIQUE INDEX IF NOT EXISTS push_endpoint ON push_bindings(app,json_extract(subscription,'$.endpoint'));
    CREATE TABLE IF NOT EXISTS push_commands (app TEXT NOT NULL,id TEXT NOT NULL,created INTEGER NOT NULL,PRIMARY KEY(app,id));
    CREATE TABLE IF NOT EXISTS push_jobs (
      app TEXT NOT NULL,id TEXT NOT NULL,device TEXT NOT NULL,generation TEXT NOT NULL,
      payload TEXT NOT NULL,expires INTEGER NOT NULL,due INTEGER NOT NULL,attempts INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY(app,id,device));
    CREATE INDEX IF NOT EXISTS push_jobs_due ON push_jobs(due);
  `);
  function execute(app, command) {
    const config = apps[app];
    if (!config || !id(command?.id)) reject('Invalid application or command');
    if (db.prepare('SELECT 1 FROM push_commands WHERE app=? AND id=?').get(app, command.id))
      return { ok: true };
    const { type, device, recipient } = command;
    if (['bind', 'unbind'].includes(type) && !id(device)) reject('Invalid device');
    if (type === 'bind' && !id(recipient)) reject('Invalid recipient');
    let subscription, payload;
    if (type === 'bind') subscription = JSON.stringify(validateSubscription(command.subscription));
    if (type === 'publish') {
      if (
        !Array.isArray(command.recipients) ||
        command.recipients.length > 1000 ||
        !command.recipients.every(id)
      )
        reject('Invalid recipients');
      const p = command.payload;
      if (
        !p ||
        typeof p.title !== 'string' ||
        p.title.length > 100 ||
        typeof p.body !== 'string' ||
        p.body.length > 400 ||
        typeof p.url !== 'string' ||
        p.url.length > 2048
      )
        reject('Invalid payload');
      let url;
      try {
        url = new URL(p.url, config.origin);
      } catch {
        reject('Invalid notification URL');
      }
      if (url.origin !== new URL(config.origin).origin || url.username || url.password)
        reject('Invalid notification URL');
      payload = JSON.stringify({ title: p.title, body: p.body, url: url.href, tag: command.id });
      if (Buffer.byteLength(payload) > 2800) reject('Notification too large');
    } else if (!['bind', 'unbind'].includes(type)) reject('Unknown command');
    db.exec('SAVEPOINT push_command');
    try {
      if (type === 'bind' || type === 'unbind') {
        // Rebinding drops queued notifications addressed to the previous selected user.
        db.prepare('DELETE FROM push_jobs WHERE app=? AND device=?').run(app, device);
        if (subscription) {
          const endpoint = JSON.parse(subscription).endpoint;
          const old = db
            .prepare(
              "SELECT device FROM push_bindings WHERE app=? AND json_extract(subscription,'$.endpoint')=?",
            )
            .get(app, endpoint);
          if (old && old.device !== device) {
            db.prepare('DELETE FROM push_jobs WHERE app=? AND device=?').run(app, old.device);
            db.prepare('DELETE FROM push_bindings WHERE app=? AND device=?').run(app, old.device);
          }
          db.prepare(
            'INSERT INTO push_bindings VALUES (?,?,?,?,?) ON CONFLICT(app,device) DO UPDATE SET recipient=excluded.recipient,subscription=excluded.subscription,generation=excluded.generation',
          ).run(app, device, recipient, subscription, command.id);
        } else db.prepare('DELETE FROM push_bindings WHERE app=? AND device=?').run(app, device);
      } else {
        for (const recipient of new Set(command.recipients)) {
          for (const binding of db
            .prepare('SELECT device,generation FROM push_bindings WHERE app=? AND recipient=?')
            .all(app, recipient)) {
            db.prepare(
              'INSERT OR IGNORE INTO push_jobs(app,id,device,generation,payload,expires,due) VALUES (?,?,?,?,?,?,?)',
            ).run(
              app,
              command.id,
              binding.device,
              binding.generation,
              payload,
              now() + 3600000,
              now(),
            );
          }
        }
      }
      db.prepare('INSERT INTO push_commands VALUES (?,?,?)').run(app, command.id, now());
      db.exec('RELEASE push_command');
      return { ok: true };
    } catch (error) {
      db.exec('ROLLBACK TO push_command; RELEASE push_command');
      throw error;
    }
  }
  let running = false,
    stopped = false;
  async function drain() {
    if (running || stopped) return;
    running = true;
    try {
      db.prepare('DELETE FROM push_jobs WHERE expires<=?').run(now());
      // Receipts outlive the application's 24-hour outbox lifetime.
      db.prepare('DELETE FROM push_commands WHERE created<?').run(now() - 7 * 86400000);
      const jobs = db
        .prepare('SELECT * FROM push_jobs WHERE due<=? ORDER BY due LIMIT 20')
        .all(now());
      for (const job of jobs) {
        const binding = db
          .prepare('SELECT * FROM push_bindings WHERE app=? AND device=? AND generation=?')
          .get(job.app, job.device, job.generation);
        const remove = () =>
          db
            .prepare('DELETE FROM push_jobs WHERE app=? AND id=? AND device=?')
            .run(job.app, job.id, job.device);
        if (!binding || !apps[job.app]) {
          remove();
          continue;
        }
        // Lease survives process death; one replica owns this SQLite database.
        db.prepare('UPDATE push_jobs SET due=? WHERE app=? AND id=? AND device=?').run(
          now() + 60000,
          job.app,
          job.id,
          job.device,
        );
        try {
          await send(
            JSON.parse(binding.subscription),
            JSON.parse(job.payload),
            Math.max(0, Math.floor((job.expires - now()) / 1000)),
            apps[job.app],
          );
          if (stopped) return;
          remove();
        } catch (error) {
          if (stopped) return;
          if ([404, 410].includes(error.statusCode)) {
            db.prepare('DELETE FROM push_bindings WHERE app=? AND device=? AND generation=?').run(
              job.app,
              job.device,
              job.generation,
            );
            remove();
          } else if (
            (error.statusCode && error.statusCode < 500 && error.statusCode !== 429) ||
            job.attempts >= 7
          )
            remove();
          else {
            const retry = Number(error.headers?.['retry-after']);
            const delay =
              Number.isFinite(retry) && retry > 0
                ? Math.min(retry * 1000, 3600000)
                : Math.min(30000 * 2 ** job.attempts, 900000);
            db.prepare(
              'UPDATE push_jobs SET attempts=attempts+1,due=? WHERE app=? AND id=? AND device=?',
            ).run(now() + delay, job.app, job.id, job.device);
          }
        }
      }
    } finally {
      running = false;
    }
  }
  return {
    execute,
    drain,
    stop: () => {
      stopped = true;
    },
  };
}
export function tokenDigest(token) {
  return createHash('sha256').update(token).digest();
}
