import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createApp } from '../src/server.js';
import {
  notificationDefaults,
  notificationPreferencesMarkup,
} from '../public/notification-options.js';
import { renderPayments } from '../public/payments-ui.js';

async function fixture(t) {
  const sent = [];
  const app = createApp({
    dbPath: ':memory:',
    password: 'notification-tests-password',
    secure: false,
    push: {
      publicKey: 'public',
      origin: 'https://mahjong.example',
      send: async (s, p) => sent.push({ device: s.endpoint.split('/').at(-1), ...p }),
    },
  });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  t.after(() => {
    app.notifications.stop();
    app.server.close();
    app.db.close();
  });
  const base = `http://127.0.0.1:${app.server.address().port}/api/`;
  function client() {
    let cookie = '';
    return async (path, body, expected = 200) => {
      const response = await fetch(base + path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { cookie, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      cookie = response.headers.get('set-cookie')?.split(';')[0] || cookie;
      const data = await response.json();
      assert.ok(
        [expected].flat().includes(response.status),
        `${path}: ${response.status} ${JSON.stringify(data)}`,
      );
      return { ...data, httpStatus: response.status };
    };
  }
  const admin = client();
  await admin('admin/login', { password: 'notification-tests-password' });
  const users = [];
  for (let i = 0; i < 5; i++) {
    const call = client();
    await call('players', { name: `P${i}` });
    const id = (await call('state')).playerId;
    const prefs = (category, enabled) =>
      call('notifications/preferences', { playerId: id, category, enabled });
    const subscribe = () =>
      call('notifications/subscribe', {
        playerId: id,
        subscription: {
          endpoint: `https://fcm.googleapis.com/fcm/send/P${i}`,
          keys: { p256dh: 'A'.repeat(87), auth: 'A'.repeat(22) },
        },
      });
    users.push({ id, call, prefs, subscribe });
  }
  async function session(points = [10, -10, 0, 0]) {
    await admin('sessions', { date: '2000-01-01', title: 'Notification test' });
    const sessions = (await admin('state')).sessions;
    const id = sessions.find((s) => !s.participants.length).id;
    for (const [i, value] of points.entries()) {
      await users[i].call(`sessions/${id}/join`, {});
      await users[i].call(`sessions/${id}/result`, {
        version: 0,
        startGame: 1,
        endGame: 1,
        points: String(value),
      });
    }
    return {
      id,
      state: async () => (await admin('state')).sessions.find((s) => s.id === id),
      settle: () => admin(`sessions/${id}/settle`, { version: 0 }),
    };
  }
  return { ...app, sent, admin, users, session, client };
}

test('completed payments notify the recipient once, except when that recipient marked completion', async (t) => {
  for (const actor of ['payer', 'recipient', 'admin', 'recipient-admin', 'opted-out', 'manual']) {
    await t.test(actor, async (t) => {
      const f = await fixture(t);
      const payee = f.users[0],
        payer = f.users[1];
      for (const user of f.users) await user.subscribe();
      const session = await f.session();
      await session.settle();
      await f.notifications.flush();
      f.sent.length = 0;
      if (actor === 'opted-out') await payee.prefs('payments', false);
      if (actor === 'recipient-admin') await f.admin('profile', { playerId: payee.id });
      const view = await payer.call('payments');
      const request = {
        ...view.transfers[0],
        revision: view.revision,
        requestId: randomUUID(),
      };
      const mark =
        actor === 'payer' || actor === 'opted-out'
          ? payer.call
          : actor === 'recipient'
            ? payee.call
            : f.admin;
      const endpoint = actor === 'manual' ? 'payments/record' : 'payments/mark';
      await mark(endpoint, request);
      await f.notifications.flush();
      const recipients = f.sent.map((p) => p.device).sort();
      assert.deepEqual(
        recipients,
        actor === 'opted-out'
          ? []
          : actor === 'payer'
            ? ['P0']
            : actor === 'recipient' || actor === 'recipient-admin'
              ? ['P1']
              : ['P0', 'P1'],
      );
      for (const notification of f.sent) {
        assert.equal(notification.title, '付款已標記完成');
        assert.equal(notification.url, 'https://mahjong.example/payments#plan');
        assert.doesNotMatch(notification.body, /\$/);
        if (notification.device === 'P0') assert.match(notification.body, /P1.*請確認收款/);
      }
      const count = f.sent.length;
      await mark(endpoint, request);
      await f.notifications.flush();
      assert.equal(f.sent.length, count, 'retries must not send duplicate notifications');
      const current = await payer.call('payments');
      await f.users[4].call('payments/mark', { ...request, requestId: randomUUID() }, 409);
      assert.equal((await payer.call('payments')).records.length, current.records.length);
      await f.notifications.flush();
      assert.equal(f.sent.length, count);
    });
  }
});

test('failed completion notifications roll back both the payment and the saved arrangements', async (t) => {
  const f = await fixture(t);
  await f.users[0].subscribe();
  const session = await f.session();
  await session.settle();
  await f.notifications.flush();
  f.sent.length = 0;
  const before = await f.users[1].call('payments');
  const request = {
    ...before.transfers[0],
    revision: before.revision,
    requestId: randomUUID(),
  };
  f.db.exec(
    "CREATE TRIGGER fail_notification BEFORE INSERT ON notification_outbox BEGIN SELECT RAISE(ABORT,'Notification failed'); END",
  );
  await f.users[1].call('payments/mark', request, 500);
  assert.deepEqual(await f.users[1].call('payments'), before);
  await f.notifications.flush();
  assert.equal(f.sent.length, 0);
  f.db.exec('DROP TRIGGER fail_notification');
  await f.users[1].call('payments/mark', request);
  await f.notifications.flush();
  assert.equal(f.sent.length, 1);
  assert.equal(f.sent[0].device, 'P0');
});

test('notification categories follow the player across devices without enabling those devices', async (t) => {
  const f = await fixture(t),
    u = f.users[0];
  assert.deepEqual((await u.call('notifications')).categories, notificationDefaults);
  assert.doesNotMatch(notificationPreferencesMarkup(), /有新牌局|newSession/);
  assert.equal(Object.keys(notificationDefaults).length, 8);
  await u.prefs('results', false);
  const other = f.client();
  await other('profile', { playerId: u.id });
  assert.equal((await other('notifications')).categories.results, false);
  assert.equal((await other('notifications')).deviceEnabled, false);
  assert.equal((await f.users[1].call('notifications')).categories.results, true);
  await u.call(
    'notifications/preferences',
    { playerId: u.id, category: 'newSessions', enabled: true },
    400,
  );
  await u.call(
    'notifications/preferences',
    { playerId: u.id, category: 'results', enabled: 'yes' },
    400,
  );
  await u.call(
    'notifications/preferences',
    { playerId: f.users[1].id, category: 'results', enabled: true },
    409,
  );
  await u.subscribe();
  await u.call('notifications/unsubscribe', { playerId: u.id });
  assert.equal((await u.call('notifications')).categories.results, false);
});

test('session broadcasts respect category preferences, exclude own actions, and do not duplicate overlapping opt-ins', async (t) => {
  const f = await fixture(t);
  for (const u of f.users) await u.subscribe();
  await f.users[0].prefs('sessions', false);
  await f.users[0].prefs('allSessions', true);
  await f.users[1].prefs('sessions', false);
  await f.users[2].prefs('allSessions', true);
  await f.users[4].prefs('allSessions', true);
  const s = await f.session();
  await s.settle();
  await f.notifications.flush();
  assert.deepEqual(f.sent.map((p) => p.device).sort(), ['P0', 'P2', 'P3', 'P4']);
  assert.ok(f.sent.every((p) => p.title === '牌局已結算' && !p.body.includes('$')));
  f.sent.length = 0;
  await f.admin(`sessions/${s.id}/reopen`, { version: 1 });
  await f.notifications.flush();
  assert.deepEqual(f.sent.map((p) => p.device).sort(), ['P0', 'P2', 'P3', 'P4']);
  f.sent.length = 0;
  await f.users[0].prefs('results', false);
  const p = (await s.state()).participants.find((p) => p.id === f.users[0].id);
  await f.admin(`sessions/${s.id}/result`, {
    playerId: p.id,
    entryId: p.entries[0].id,
    version: p.result_version,
    startGame: 1,
    endGame: 1,
    points: '11',
  });
  await f.notifications.flush();
  assert.equal(f.sent.length, 0);
  await f.users[0].prefs('results', true);
  await f.admin(`sessions/${s.id}/result`, {
    playerId: p.id,
    entryId: p.entries[0].id,
    version: p.result_version + 1,
    startGame: 1,
    endGame: 1,
    points: '10',
  });
  await f.notifications.flush();
  assert.deepEqual(
    f.sent.map((p) => p.device),
    ['P0'],
  );
});

test('ranking notifications use only lifetime points with shared ranks and only fire after settlement', async (t) => {
  const f = await fixture(t);
  for (const u of f.users) {
    await u.subscribe();
    await u.prefs('sessions', false);
  }
  const first = await f.session([30, 10, -10, -30]);
  await first.settle();
  await f.notifications.flush();
  f.sent.length = 0;
  await f.users[0].prefs('ranking', true);
  await f.users[1].prefs('ranking', true);
  const second = await f.session([-20, 20, 0, 0]);
  await f.notifications.flush();
  assert.equal(f.sent.length, 0);
  await second.settle();
  await f.notifications.flush();
  assert.deepEqual(f.sent.map((p) => [p.device, p.body]).sort(), [
    ['P0', '排名下降 1 名，到第 2 名'],
    ['P1', '排名上升 1 名，到第 1 名'],
  ]);
  assert.ok(f.sent.every((p) => p.url === 'https://mahjong.example/rankings#total'));
  f.sent.length = 0;
  await f.admin(`sessions/${second.id}/reopen`, { version: 1 });
  await f.admin(`sessions/${second.id}/settle`, { version: 2 });
  await f.notifications.flush();
  assert.equal(f.sent.length, 0);
  const third = await f.session([10, -10, 0, 0]);
  await third.settle();
  await f.notifications.flush();
  assert.deepEqual(
    f.sent.map((p) => [p.device, p.body]),
    [['P0', '排名上升 1 名，到第 1 名']],
  );
});

test('manual payment reminders enforce creditor identity, opt-in, current plans, and atomic 24-hour rate limits', async (t) => {
  const f = await fixture(t),
    payer = f.users[1],
    payee = f.users[0];
  const s = await f.session();
  await s.settle();
  const plan = await payee.call('payments');
  const transfer = plan.transfers[0];
  assert.equal(transfer.payerId, payer.id);
  assert.equal(transfer.payeeId, payee.id);
  const payload = { ...transfer, revision: plan.revision, playerId: payee.id };
  await payer.call('payments/remind', { ...payload, playerId: payer.id }, 403);
  await f.admin('payments/remind', { ...payload, playerId: f.users[4].id }, 400);
  await payee.call('payments/remind', { ...payload, playerId: payer.id }, 409);
  await payee.call('payments/remind', { ...payload, amountMicros: '1' }, 409);
  await payee.call('payments/remind', payload, 409); // No subscribed device.
  assert.equal(f.db.prepare('SELECT count(*) AS n FROM payment_reminders').get().n, 0);
  await payer.subscribe();
  await payer.prefs('reminders', false);
  await payee.call('payments/remind', payload, 409);
  assert.equal(f.db.prepare('SELECT count(*) AS n FROM payment_reminders').get().n, 0);
  await payer.prefs('reminders', true);
  const responses = await Promise.all([
    payee.call('payments/remind', payload, [200, 429]),
    payee.call('payments/remind', payload, [200, 429]),
  ]);
  assert.deepEqual(responses.map((r) => r.httpStatus).sort(), [200, 429]);
  await f.notifications.flush();
  assert.deepEqual(
    f.sent.map((p) => [p.device, p.title, p.body]),
    [['P1', '付款提醒', 'P0 提醒你結清 $2.50']],
  );
  const updated = await payee.call('payments');
  assert.ok(updated.transfers[0].reminderAfter > Date.now());
  const html = renderPayments(updated, { playerId: payee.id, admin: false }, { view: 'plan' });
  assert.match(html, /data-action="remind-payment"[^>]+disabled/);
  assert.doesNotMatch(
    renderPayments(updated, { playerId: payer.id, admin: false }, { view: 'plan' }),
    /data-action="remind-payment"/,
  );
  assert.doesNotMatch(
    renderPayments(updated, { playerId: f.users[4].id, admin: true }, { view: 'plan' }),
    /data-action="remind-payment"/,
  );
  f.db.prepare('UPDATE payment_reminders SET sent_at=?').run(Date.now() - 86400001);
  await payee.call('payments/remind', payload);
  await f.notifications.flush();
  assert.equal(f.sent.length, 2);
  await payer.call('payments/mark', {
    ...transfer,
    revision: plan.revision,
    requestId: randomUUID(),
  });
  const paid = await payee.call('payments');
  assert.equal(paid.transfers.length, 0);
  await payee.call('payments/remind', payload, 409);
  await payee.call('payments/remind', { ...payload, revision: paid.revision }, 409);
});
