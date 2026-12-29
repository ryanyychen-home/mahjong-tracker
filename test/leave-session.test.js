import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/server.js';
import { renderSession, resultForm } from '../public/session-ui.js';

test('players remove only their own active results and leave/rejoin without losing edit versions', async (t) => {
  const password = 'leave-session-test-password';
  const { server, db } = createApp({ dbPath: ':memory:', password, secure: false });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    server.close();
    db.close();
  });
  const base = `http://127.0.0.1:${server.address().port}/api/`;
  const client = () => {
    let cookie = '';
    return async (path, body, expected = 200) => {
      const response = await fetch(base + path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { cookie, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (response.headers.has('set-cookie'))
        cookie = response.headers.get('set-cookie').split(';')[0];
      const data = await response.json();
      assert.ok(
        [expected].flat().includes(response.status),
        JSON.stringify({ status: response.status, data }),
      );
      return { ...data, httpStatus: response.status };
    };
  };
  const admin = client(),
    a = client(),
    b = client(),
    anonymous = client();
  await admin('admin/login', { password });
  await a('players', { name: 'Alice' });
  await b('players', { name: 'Bob' });
  const aid = (await a('state')).playerId,
    bid = (await b('state')).playerId;
  db.prepare(
    "INSERT INTO sessions(id,date,total_rounds) VALUES ('leave-test','2026-12-02',1)",
  ).run();
  const path = 'sessions/leave-test';
  const session = async () => (await a('state')).sessions[0];
  const leave = (s) => ({ playerId: aid, version: s.version, revision: s.revision });
  await anonymous(path + '/leave', {}, 400);
  await a(path + '/join', {});
  await b(path + '/join', {});
  let s = await session();
  await a(path + '/leave', { ...leave(s), playerId: bid }, 409);
  const firstLeave = leave(s);
  await Promise.all([a(path + '/leave', firstLeave), a(path + '/leave', firstLeave)]);
  assert.deepEqual(
    (await session()).participants.map((p) => p.id),
    [bid],
  );
  await a(path + '/result', { points: '0', rounds: 1, version: 0 }, 400);
  await a(path + '/join', {});
  await a(path + '/join', {});
  assert.equal((await session()).participants.length, 2);
  await a(path + '/leave', firstLeave, 409);
  s = await session();
  // Explicit zero is a saved result, and a concurrent submission invalidates the leave confirmation.
  await a(path + '/result', { points: '0', rounds: 1, version: 0 });
  await a(path + '/leave', leave(s), 409);
  await a(path + '/leave', leave(await session()), 409);
  await b(path + '/delete-result', { playerId: aid, version: 1 }, 403);
  await a(path + '/delete-result', { playerId: aid, version: 0 }, 409);
  await a(path + '/delete-result', { playerId: aid, version: 1 });
  assert.equal((await session()).participants.find((p) => p.id === aid).points, null);
  await a(path + '/leave', leave(await session()));
  assert.equal((await session()).participants.length, 1);
  await a(path + '/join', {});
  assert.equal((await session()).participants.find((p) => p.id === aid).result_version, 2);
  await a(path + '/result', { points: '7', rounds: 1, version: 0 }, 409);
  await a(path + '/result', { points: '7', rounds: 1, version: 2 });
  await a(path + '/leave', leave(await session()), 409);
  await a(path + '/delete-result', { playerId: aid, version: 3 });
  s = await session();
  const race = await Promise.all([
    a(path + '/leave', leave(s), [200, 409]),
    a(path + '/result', { points: '-7', rounds: 1, version: 4 }, [200, 400]),
  ]);
  assert.ok(
    (race[0].httpStatus === 200 && race[1].httpStatus === 400) ||
      (race[0].httpStatus === 409 && race[1].httpStatus === 200),
  );
  s = await session();
  if (s.participants.some((p) => p.id === aid)) {
    const result = s.participants.find((p) => p.id === aid);
    await a(path + '/delete-result', { playerId: aid, version: result.result_version });
    await a(path + '/leave', leave(await session()));
  }
  // Departed players do not require results for settlement.
  await b(path + '/result', { points: '0', rounds: 1, version: 0 });
  await admin(path + '/settings', { version: s.version, totalRounds: 1, finalized: true });
  s = await session();
  await admin(path + '/settle', { version: s.version, acknowledgeWarning: true });
  s = await session();
  assert.equal(s.status, 'settled');
  assert.deepEqual(
    s.participants.map((p) => p.id),
    [bid],
  );
  await b(path + '/delete-result', { playerId: bid, version: 1 }, 409);
  await b(path + '/leave', { playerId: bid, version: s.version, revision: s.revision }, 409);
  assert.equal(
    db
      .prepare('SELECT points FROM results WHERE session_id=? AND player_id=?')
      .get('leave-test', bid).points,
    0,
  );
});

test('session controls offer leaving only without results and omit the retired whole-session delete action', () => {
  const s = {
    id: 'test',
    date: '2026-12-02',
    status: 'active',
    base_units: 300,
    tai_units: 100,
    multiplier_units: 2500,
    participants: [{ id: 'a', name: 'Alice', points: null, rounds: null }],
  };
  const state = { playerId: 'a', admin: false };
  const format = { amount: String, number: String };
  assert.match(renderSession(s, state, format), /data-action="leave"/);
  s.participants[0].points = 0;
  s.participants[0].rounds = 1;
  assert.doesNotMatch(renderSession(s, state, format), /data-action="leave"/);
  assert.doesNotMatch(renderSession(s, state, format), /data-action="delete-result"/);
  assert.match(renderSession(s, state, format), /我的成績/);
  assert.doesNotMatch(resultForm(s, s.participants[0]), /data-action="delete-result"/);
  assert.doesNotMatch(
    renderSession(s, { ...state, playerId: 'b' }, format),
    /data-action="delete-result"|data-action="leave"/,
  );
  s.status = 'settled';
  assert.doesNotMatch(
    renderSession(s, state, format),
    /data-action="delete-result"|data-action="leave"/,
  );
});
