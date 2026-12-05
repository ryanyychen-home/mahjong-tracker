import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp, parsePoints } from '../src/server.js';

test('whole-point parsing distinguishes missing and zero and rejects decimals', () => {
  assert.equal(parsePoints('0'), 0);
  assert.equal(parsePoints('-10'), -1000);
  assert.equal(parsePoints('+10'), 1000);
  for (const bad of ['', null, 0, '0.001', '1.5', '1.0', '1e3', 'NaN'])
    assert.throws(() => parsePoints(bad));
});
test('complete rotating-player lifecycle, persistent identity, permissions and concurrent writes', async (t) => {
  const password = 'testing-password-123';
  const { server, db } = createApp({ dbPath: ':memory:', password, secure: false });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => {
    server.close();
    db.close();
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const client = () => {
    let cookie = '';
    return async (path, body, expected = 200) => {
      const r = await fetch(base + '/api/' + path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { cookie, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (r.headers.get('set-cookie')) cookie = r.headers.get('set-cookie').split(';')[0];
      const data = await r.json();
      assert.equal(r.status, expected, JSON.stringify(data));
      return data;
    };
  };
  const admin = client();
  await admin('state');
  await admin('admin/login', { password: 'wrong' }, 401);
  await admin('admin/login', { password });
  const people = [];
  for (let i = 0; i < 6; i++) {
    const call = client();
    await call('players', { name: `玩家 ${i + 1}`, zelle: i === 0 ? 'test@example.com' : '' });
    const st = await call('state');
    people.push({ call, id: st.playerId });
  }
  const [a, b] = people;
  await a.call('sessions', { date: '2026-12-02', title: 'unauthorized' }, 403);
  await admin('profile', { playerId: a.id });
  assert.equal((await admin('state')).admin, true);
  await admin('profile', { playerId: b.id });
  assert.equal((await admin('state')).admin, true);
  assert.equal((await a.call('state')).playerId, a.id);
  await admin('sessions', { date: '2026-12-02', title: '輪替測試', totalRounds: 4 });
  let st = await admin('state'),
    s = st.sessions[0];
  const path = `sessions/${s.id}`;
  // Retain coverage for old clients editing legacy totals; new sessions use ranges.
  db.prepare("UPDATE sessions SET recording_mode='total' WHERE id=?").run(s.id);
  for (const { call } of people) await call(path + '/join', {});
  await Promise.all([a.call(path + '/join', {}), a.call(path + '/join', {})]);
  assert.equal((await admin('state')).sessions[0].participants.length, 6);
  await a.call(path + '/result', { playerId: b.id, points: '0', rounds: 1, version: 0 }, 403);
  await a.call(path + '/result', { points: '', rounds: 1, version: 0 }, 400);
  await a.call(path + '/result', { points: '1.5', rounds: 1, version: 0 }, 400);
  await a.call(path + '/result', { points: '0', rounds: 5, version: 0 }, 400);
  await a.call(path + '/settings', { totalRounds: 4, finalized: true, version: 0 }, 403);
  await admin(path + '/settle', { version: 0 }, 400);
  await admin(path + '/settings', { totalRounds: 4, finalized: true, version: 0 });
  await admin(path + '/settings', { totalRounds: 4, finalized: true, version: 0 }, 409);
  await admin(path + '/settle', { version: 1 }, 400);
  const values = ['10', '20', '-30', '100', '-100', '0'];
  const rounds = [4, 4, 3, 2, 2, 1];
  for (let i = 0; i < 6; i++)
    await people[i].call(path + '/result', { points: values[i], rounds: rounds[i], version: 0 });
  await a.call(path + '/result', { points: '10', rounds: 4, version: 0 }, 409);
  const requests = await Promise.all([
    a.call(path + '/result', { points: '11', rounds: 4, version: 1 }),
    admin(path + '/result', { playerId: a.id, points: '11', rounds: 4, version: 1 }, 409),
  ]);
  assert.equal(requests.length, 2);
  await admin(path + '/settle', { version: 1 }, 400);
  await admin(path + '/result', { playerId: a.id, points: '10', rounds: 4, version: 2 });
  await admin(path + '/settings', { totalRounds: 3, finalized: true, version: 1 }, 400);
  await admin(path + '/settle', { version: 1 });
  s = (await admin('state')).sessions[0];
  assert.equal(s.status, 'settled');
  assert.equal(
    s.participants.reduce((n, p) => n + p.points, 0),
    0,
  );
  await a.call(path + '/result', { points: '3', rounds: 4, version: 3 }, 409);
  await a.call(path + '/join', {}, 409);
  await a.call(path + '/reopen', { version: 2 }, 403);
  await admin(path + '/reopen', { version: 2 });
  assert.equal((await admin('state')).sessions.filter((s) => s.status === 'settled').length, 0);
  await people[5].call(path + '/result', { points: '0', rounds: 2, version: 1 });
  await admin(path + '/settle', { version: 3 }, 400);
  await admin(path + '/settle', { version: 3, acknowledgeWarning: true });
  assert.equal((await admin('state')).sessions[0].status, 'settled');
  await admin('admin/logout', {});
  assert.equal((await admin('state')).admin, false);
  assert.equal((await admin('state')).playerId, b.id);
  await admin(path + '/reopen', { version: 4 }, 403);
});

test('database restart preserves browser admin session and player; secure cookie and CSRF protection', async (t) => {
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dir = mkdtempSync(join(tmpdir(), 'mahjong-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const options = {
    dbPath: join(dir, 'test.sqlite'),
    password: 'persistent-admin-password',
    secure: true,
  };
  let app = createApp(options);
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  let base = `http://127.0.0.1:${app.server.address().port}`;
  const r = await fetch(base + '/api/state');
  const cookie = r.headers.get('set-cookie');
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /Secure/);
  assert.match(cookie, /SameSite=Strict/);
  assert.match(cookie, /__Host-/);
  let currentCookie = cookie.split(';')[0];
  async function post(path, body, origin) {
    return fetch(base + '/api/' + path, {
      method: 'POST',
      headers: {
        cookie: currentCookie,
        'Content-Type': 'application/json',
        ...(origin ? { origin } : {}),
      },
      body: JSON.stringify(body),
    });
  }
  assert.equal(
    (await post('players', { name: '持久玩家', zelle: '+1 (415) 555-0123' })).status,
    200,
  );
  const login = await post('admin/login', { password: options.password });
  currentCookie = login.headers.get('set-cookie').split(';')[0];
  assert.equal((await post('admin/logout', {}, 'https://evil.example')).status, 403);
  await new Promise((r) => app.server.close(r));
  app.db.close();
  app = createApp(options);
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${app.server.address().port}`;
  const st = await (
    await fetch(base + '/api/state', { headers: { cookie: currentCookie } })
  ).json();
  assert.equal(st.admin, true);
  assert.ok(st.playerId);
  assert.equal(st.players[0].name, '持久玩家');
  await new Promise((r) => app.server.close(r));
  app.db.close();
});
