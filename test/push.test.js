import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createPushSender, validateSubscription } from '../src/push/sender.js';
import { createSenderServer } from '../src/push/service.js';
import { createApp } from '../src/server.js';
import { createNotifications, notificationConfig } from '../src/notifications.js';
import { generateVAPIDKeys } from 'web-push';

const subscription = (name = 'one') => ({
  endpoint: `https://fcm.googleapis.com/fcm/send/${name}`,
  keys: { p256dh: 'A'.repeat(87), auth: 'A'.repeat(22) },
});
const apps = {
  one: { origin: 'https://one.example', token: 'a'.repeat(40) },
  two: { origin: 'https://two.example', token: 'b'.repeat(40) },
};
const bind = (id = 'binding', device = 'device', recipient = 'player') => ({
  id,
  type: 'bind',
  device,
  recipient,
  subscription: subscription(device),
});
const publish = (id = 'message') => ({
  id,
  type: 'publish',
  recipients: ['player'],
  payload: { title: 'Updated', body: 'Details', url: '/sessions/one' },
});

test('sender isolates apps, deduplicates commands, and validates destinations', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const sent = [];
  const sender = createPushSender({ db, apps, send: async (s, p) => sent.push([s, p]) });
  sender.execute('one', bind());
  sender.execute('two', bind());
  sender.execute('one', publish());
  sender.execute('one', publish());
  assert.equal(db.prepare('SELECT count(*) AS n FROM push_jobs').get().n, 1);
  await sender.drain();
  assert.equal(sent.length, 1);
  assert.equal(sent[0][1].url, 'https://one.example/sessions/one');
  assert.throws(() =>
    sender.execute('one', {
      ...publish('bad'),
      payload: { title: 'x', body: 'x', url: 'https://evil.example' },
    }),
  );
  for (const endpoint of [
    'http://fcm.googleapis.com/a',
    'https://127.0.0.1/a',
    'https://fcm.googleapis.com.evil.example/a',
    'https://fcm.googleapis.com:8443/a',
  ])
    assert.throws(() => validateSubscription({ ...subscription(), endpoint }));
  assert.equal(db.prepare('SELECT count(*) AS n FROM push_bindings WHERE app=?').get('two').n, 1);
});

test('rebindings and unsubscriptions invalidate pending deliveries', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const sent = [];
  const sender = createPushSender({ db, apps, send: async (s, p) => sent.push(p) });
  sender.execute('one', bind());
  sender.execute('one', publish());
  sender.execute('one', bind('new-binding', 'device', 'someone-else'));
  await sender.drain();
  assert.equal(sent.length, 0);
  sender.execute('one', { ...publish('new-message'), recipients: ['someone-else'] });
  sender.execute('one', { id: 'unsubscribe', type: 'unbind', device: 'device' });
  await sender.drain();
  assert.equal(sent.length, 0);
  assert.equal(db.prepare('SELECT count(*) AS n FROM push_bindings').get().n, 0);
});

test('durable queue retries transient errors, survives sender recreation, expires, and removes gone subscriptions', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  let clock = 100000,
    attempts = 0;
  let sender = createPushSender({
    db,
    apps,
    now: () => clock,
    send: async () => {
      attempts++;
      throw { statusCode: 503 };
    },
  });
  sender.execute('one', bind());
  sender.execute('one', publish());
  await sender.drain();
  assert.equal(attempts, 1);
  await sender.drain();
  assert.equal(attempts, 1);
  clock += 30001;
  sender = createPushSender({
    db,
    apps,
    now: () => clock,
    send: async () => {
      attempts++;
      throw { statusCode: 410 };
    },
  });
  await sender.drain();
  assert.equal(attempts, 2);
  assert.equal(db.prepare('SELECT count(*) AS n FROM push_bindings').get().n, 0);
  sender.execute('one', bind('b2'));
  sender.execute('one', publish('m2'));
  clock += 3600001;
  await sender.drain();
  assert.equal(attempts, 2);
  assert.equal(db.prepare('SELECT count(*) AS n FROM push_jobs').get().n, 0);
});

test('internal HTTP credentials scope commands to an app, never a supplied app ID', async (t) => {
  const db = new DatabaseSync(':memory:');
  const { server } = createSenderServer({ db, apps: structuredClone(apps), send: async () => {} });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => {
    server.close();
    db.close();
  });
  const url = `http://127.0.0.1:${server.address().port}/v1/commands`;
  const request = (token, command) =>
    fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(command),
    });
  assert.equal((await request('wrong', bind())).status, 401);
  assert.equal((await request(apps.one.token, { ...bind(), app: 'two' })).status, 200);
  assert.equal(db.prepare('SELECT app FROM push_bindings').get().app, 'one');
  assert.equal((await request(apps.two.token, publish())).status, 200);
  assert.equal(db.prepare('SELECT count(*) AS n FROM push_jobs').get().n, 0);
});

test('app subscriptions, atomic event outbox, player switching and cookie rotation', async (t) => {
  const sent = [];
  const { server, db, notifications } = createApp({
    dbPath: ':memory:',
    password: 'test-password-123',
    secure: false,
    push: {
      publicKey: 'test-public',
      origin: 'https://one.example',
      send: async (s, p) => sent.push(p),
    },
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => {
    server.close();
    db.close();
  });
  const base = `http://127.0.0.1:${server.address().port}/api/`;
  function client() {
    let cookie = '';
    return async (path, body) => {
      const r = await fetch(base + path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { cookie, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      cookie = r.headers.get('set-cookie')?.split(';')[0] || cookie;
      const data = await r.json();
      assert.equal(r.status, 200, JSON.stringify(data));
      return data;
    };
  }
  const user = client(),
    admin = client();
  await user('players', { name: 'User', zelle: '' });
  const state = await user('state');
  const playerId = state.playerId;
  await user('notifications/subscribe', { playerId, subscription: subscription() });
  await user('admin/login', { password: 'test-password-123' });
  assert.equal((await user('notifications')).deviceEnabled, true);
  await admin('admin/login', { password: 'test-password-123' });
  await admin('sessions', { date: '2020-01-01', title: 'Test' });
  let session = (await admin('state')).sessions[0];
  await admin(`sessions/${session.id}/add-player`, { playerId, version: session.version });
  assert.equal(db.prepare('SELECT count(*) AS n FROM notification_outbox').get().n, 2);
  await notifications.flush();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].title, '已加入牌局');
  db.exec('BEGIN');
  notifications.publish([playerId], null, 'Rollback', 'Body', '/sessions');
  db.exec('ROLLBACK');
  await notifications.flush();
  assert.equal(sent.length, 1);
  await user('players', { name: 'Other', zelle: '' });
  assert.equal((await user('notifications')).deviceEnabled, false);
  notifications.publish([playerId], null, 'Old user', 'Body', '/sessions');
  await notifications.flush();
  assert.equal(sent.length, 1);
});

test('remote mode uses the same contract and retains outbox commands across sender downtime', async (t) => {
  const senderDb = new DatabaseSync(':memory:');
  const { server: remote, sender } = createSenderServer({
    db: senderDb,
    apps: structuredClone(apps),
    send: async () => {},
  });
  await new Promise((r) => remote.listen(0, '127.0.0.1', r));
  const config = {
    publicKey: 'public',
    remote: 'http://127.0.0.1:0',
    token: apps.one.token,
    origin: apps.one.origin,
  };
  const app = createApp({ dbPath: ':memory:', password: 'test-password-123', push: config });
  t.after(() => {
    app.notifications.stop();
    app.db.close();
    remote.close();
    senderDb.close();
  });
  assert.equal(
    app.db.prepare("SELECT name FROM sqlite_master WHERE name='push_bindings'").get(),
    undefined,
  );
  app.notifications.publish(['player'], null, 'Remote', 'Body', '/sessions');
  await assert.rejects(app.notifications.flush());
  assert.equal(app.db.prepare('SELECT count(*) AS n FROM notification_outbox').get().n, 1);
  config.remote = `http://127.0.0.1:${remote.address().port}`;
  sender.execute('one', bind());
  await app.notifications.flush();
  assert.equal(app.db.prepare('SELECT count(*) AS n FROM notification_outbox').get().n, 0);
  assert.equal(senderDb.prepare('SELECT count(*) AS n FROM push_jobs').get().n, 1);
});

test('configuration is disabled by default and fails early for incomplete credentials', () => {
  assert.equal(notificationConfig({}), null);
  assert.throws(() => notificationConfig({ VAPID_PUBLIC_KEY: 'only-one-key' }));
  assert.throws(() =>
    createSenderServer({ db: new DatabaseSync(':memory:'), apps: {}, send: async () => {} }),
  );
});

test('established Web Push transport validates real VAPID keys without contacting a provider', async () => {
  const { webPushTransport } = await import('../src/push/sender.js');
  const keys = generateVAPIDKeys();
  assert.equal(
    typeof webPushTransport({ ...keys, subject: 'mailto:test@example.com' }),
    'function',
  );
  assert.throws(() => webPushTransport({ publicKey: 'bad', privateKey: 'bad', subject: 'bad' }));
});

test('unsubscribing while push is unconfigured survives re-enabling the embedded sender', (t) => {
  const config = { publicKey: 'public', origin: apps.one.origin, send: async () => {} };
  const app = createApp({ dbPath: ':memory:', password: 'test-password-123', push: config });
  t.after(() => app.db.close());
  app.db.exec(
    "INSERT INTO players(id,name) VALUES('player','Player'); INSERT INTO devices(token_hash,player_id,expires_at,notification_id) VALUES('token','player',9999999999999,'device')",
  );
  app.notifications.subscribe({ notification_id: 'device', player_id: 'player' }, subscription());
  app.notifications.stop();
  createNotifications(app.db, null).unbind('device');
  const restarted = createNotifications(app.db, config);
  t.after(() => restarted.stop());
  restarted.publish(['player'], null, 'Old user', 'Body', '/sessions');
  assert.equal(app.db.prepare('SELECT count(*) AS n FROM push_bindings').get().n, 0);
  assert.equal(app.db.prepare('SELECT count(*) AS n FROM push_jobs').get().n, 0);
});
