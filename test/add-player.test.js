import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/server.js';
import { renderSession } from '../public/session-ui.js';
import { sessionAdminPlayerPicker } from '../public/session-games.js';

test('only admins add existing players to future and live sessions, preserving profiles and results', async (t) => {
  const password = 'add-player-test-password';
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
      assert.equal(response.status, expected, JSON.stringify(data));
      return data;
    };
  };
  const admin = client(),
    player = client(),
    anonymous = client();
  await admin('admin/login', { password });
  await player('players', { name: 'Alice' });
  const playerId = (await player('state')).playerId;
  for (const [id, date] of [
    ['live', '2000-01-01'],
    ['future', '2099-01-01'],
  ]) {
    db.prepare('INSERT INTO sessions(id,date,total_rounds,finalized) VALUES (?,?,1,1)').run(
      id,
      date,
    );
    const path = `sessions/${id}`;
    const session = async () => (await admin('state')).sessions.find((s) => s.id === id);
    await player(path + '/join', { playerId: 'different-account' }, 409);
    await anonymous(path + '/add-player', { playerId, version: 0 }, 403);
    await player(path + '/add-player', { playerId, version: 0 }, 403);
    for (const invalid of [undefined, null, '', 123, {}])
      await admin(path + '/add-player', { playerId: invalid, version: 0 }, 400);
    await admin(path + '/add-player', { playerId: 'missing', version: 0 }, 404);
    await admin(path + '/add-player', { playerId, version: 99 }, 409);
    await admin(path + '/add-player', { playerId }, 409);
    assert.equal((await session()).participants.length, 0);
    const before = await session();
    await Promise.all([
      admin(path + '/add-player', { playerId, version: 0 }),
      player(path + '/join', {}),
    ]);
    const added = await session();
    assert.equal(added.participants.length, 1);
    assert.equal(added.participants[0].id, playerId);
    assert.equal(added.participants[0].points, null);
    assert.ok(added.revision > before.revision);
    await admin(path + '/delete', { version: 0, revision: before.revision }, 409);
    await admin(path + '/add-player', { playerId, version: 0 });
    assert.equal((await session()).revision, added.revision);
    await player(path + '/leave', { playerId, version: 0, revision: added.revision });
    await admin(path + '/add-player', { playerId, version: 0 });
    assert.equal((await session()).participants.length, 1);
    const removal = { playerId, version: 0, revision: (await session()).revision };
    await anonymous(path + '/remove-player', removal, 403);
    await player(path + '/remove-player', removal, 403);
    await admin(path + '/remove-player', { ...removal, revision: -1 }, 409);
    await Promise.all([
      admin(path + '/remove-player', removal),
      admin(path + '/remove-player', removal),
    ]);
    assert.equal((await session()).participants.length, 0);
    await admin(path + '/add-player', { playerId, version: 0 });
    await admin(path + '/remove-player', removal, 409);
    if (id === 'future') {
      await admin(path + '/result', { playerId, points: '0', rounds: 1, version: 0 }, 400);
    } else {
      // A newly added player still needs a result before the session can settle.
      await admin(path + '/settle', { version: 0, acknowledgeWarning: true }, 400);
      await admin(path + '/result', { playerId, points: '0', rounds: 1, version: 0 });
      await admin(
        path + '/remove-player',
        {
          playerId,
          version: 0,
          revision: (await session()).revision,
          onlyEmpty: true,
        },
        409,
      );
      assert.equal((await session()).participants[0].points, 0);
      await admin(path + '/add-player', { playerId, version: 0 });
      assert.equal((await session()).participants[0].result_version, 1);
      assert.equal((await session()).participants[0].points, 0);
      await admin(path + '/settle', { version: 0, acknowledgeWarning: true });
      await admin(path + '/add-player', { playerId, version: 1 }, 409);
      await admin(path + '/reopen', { version: 1 });
      await admin(path + '/add-player', { playerId, version: 2 });
      const beforeRemoval = await session();
      const remove = { playerId, version: 2, revision: beforeRemoval.revision };
      // A score edit invalidates a previously opened removal confirmation.
      await admin(path + '/result', { playerId, points: '0', rounds: 1, version: 1, note: 'test' });
      await admin(path + '/remove-player', remove, 409);
      await admin(path + '/settle', { version: 2, acknowledgeWarning: true });
      await admin(
        path + '/remove-player',
        { ...remove, version: 3, revision: (await session()).revision },
        409,
      );
      await admin(path + '/reopen', { version: 3 });
      await admin(path + '/remove-player', {
        playerId,
        version: 4,
        revision: (await session()).revision,
      });
      assert.equal((await session()).participants.length, 0);
      await admin(path + '/add-player', { playerId, version: 4 });
      assert.equal((await session()).participants[0].points, null);
      assert.equal((await session()).participants[0].note, '');
      assert.equal((await session()).participants[0].result_version, 3);
    }
  }
  assert.equal((await admin('state')).playerId, null);
  assert.equal((await player('state')).playerId, playerId);
  await admin('sessions/live/delete', {
    version: 4,
    revision: (await admin('state')).sessions.find((s) => s.id === 'live').revision,
  });
  await admin('sessions/live/add-player', { playerId, version: 4 }, 404);
});

test('add-player controls are admin-only for open sessions and exclude current participants', () => {
  const s = {
    id: 'session',
    date: '2000-01-01',
    status: 'active',
    base_units: 300,
    tai_units: 100,
    multiplier_units: 2500,
    participants: [{ id: 'a', name: 'Alice', points: null }],
  };
  const state = { admin: true, playerId: null, sessions: [s] };
  for (const date of ['2000-01-01', '2099-01-01']) {
    s.date = date;
    assert.match(renderSession(s, state, { amount: String }), /data-action="add-player"/);
    assert.match(renderSession(s, state, { amount: String }), /data-action="add-game"/);
    assert.doesNotMatch(
      renderSession(s, { ...state, admin: false }, { amount: String }),
      /data-action="add-player"|data-action="add-game"/,
    );
  }
  state.players = [
    { id: 'a', name: 'Alice' },
    { id: 'b', name: '<Bob & friends>' },
  ];
  const html = sessionAdminPlayerPicker(s, state, 'add-player');
  assert.doesNotMatch(html, /data-player="a"/);
  assert.match(html, /data-player="b"/);
  assert.match(html, /&lt;Bob &amp; friends&gt;/);
  s.status = 'settled';
  assert.doesNotMatch(
    renderSession(s, state, { amount: String }),
    /data-action="add-player"|data-action="add-game"/,
  );
});

test('admins create and join players atomically without changing identity or creating duplicates', async (t) => {
  const password = 'admin-player-create-test';
  const { server, db } = createApp({ dbPath: ':memory:', password, secure: false });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    server.close();
    db.close();
  });
  const origin = `http://127.0.0.1:${server.address().port}/api/`;
  const client = () => {
    let cookie = '';
    return async (path, body, expected = 200) => {
      const response = await fetch(origin + path, {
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
      return { ...data, status: response.status };
    };
  };
  const admin = client(),
    member = client(),
    anonymous = client();
  await admin('admin/login', { password });
  await admin('players', { name: 'Admin' });
  await member('players', { name: 'Existing' });
  const adminId = (await admin('state')).playerId;
  const memberId = (await member('state')).playerId;
  for (const [id, date] of [
    ['live', '2000-01-01'],
    ['future', '2099-01-01'],
    ['closed', '2000-01-01'],
    ['deleted', '2000-01-01'],
    ['rollback', '2000-01-01'],
  ])
    db.prepare('INSERT INTO sessions(id,date,total_rounds,finalized) VALUES (?,?,1,1)').run(
      id,
      date,
    );
  db.prepare("UPDATE sessions SET status='settled' WHERE id='closed'").run();
  db.prepare("UPDATE sessions SET deleted_at=CURRENT_TIMESTAMP WHERE id='deleted'").run();
  const count = () => db.prepare('SELECT COUNT(*) AS n FROM players').get().n;
  const initial = count();
  await anonymous('sessions/live/add-player', { name: 'Unauthorized', version: 0 }, 403);
  await member('sessions/live/add-player', { name: 'Unauthorized', version: 0 }, 403);
  await admin('sessions/live/add-player', { name: 'Stale', version: 99 }, 409);
  await admin('sessions/live/add-player', { name: 'MissingVersion' }, 409);
  for (const name of [null, '', '   ', 42, {}, 'x'.repeat(13)])
    await admin('sessions/live/add-player', { name, version: 0 }, 400);
  await admin('sessions/live/add-player', { name: 'ｅｘｉｓｔｉｎｇ', version: 0 }, 409);
  await admin(
    'sessions/live/add-player',
    { name: 'Ambiguous', playerId: memberId, version: 0 },
    400,
  );
  await admin('sessions/closed/add-player', { name: 'Closed', version: 0 }, 409);
  await admin('sessions/deleted/add-player', { name: 'Deleted', version: 0 }, 404);
  await admin('sessions/missing/add-player', { name: 'Missing', version: 0 }, 404);
  assert.equal(count(), initial);
  const created = await admin('sessions/live/add-player', { name: ' New Guest ', version: 0 });
  const account = db.prepare('SELECT * FROM players WHERE id=?').get(created.playerId);
  assert.equal(account.name, 'New Guest');
  assert.equal(account.zelle, '');
  assert.equal(account.title, '');
  assert.equal(account.title_color, 'lavender');
  const session = (await admin('state')).sessions.find((s) => s.id === 'live');
  assert.deepEqual(
    session.participants.map((p) => p.id),
    [created.playerId],
  );
  assert.equal(session.participants[0].points, null);
  assert.ok(session.revision > 0);
  await admin('sessions/live/add-player', { name: 'new guest', version: 0 }, 409);
  const concurrent = await Promise.all([
    admin('sessions/future/add-player', { name: 'FutureGuest', version: 0 }, [200, 409]),
    admin('sessions/future/add-player', { name: 'FutureGuest', version: 0 }, [200, 409]),
  ]);
  assert.deepEqual(concurrent.map((r) => r.status).sort(), [200, 409]);
  assert.equal(count(), initial + 2);
  assert.equal(
    (await admin('state')).sessions.find((s) => s.id === 'future').participants.length,
    1,
  );
  assert.equal((await admin('state')).playerId, adminId);
  assert.equal((await member('state')).playerId, memberId);
  db.exec(
    "CREATE TEMP TRIGGER reject_test_join BEFORE INSERT ON participation WHEN NEW.session_id='rollback' BEGIN SELECT RAISE(ABORT,'Test participation failure'); END;",
  );
  await admin('sessions/rollback/add-player', { name: 'Rollback', version: 0 }, 500);
  assert.equal(count(), initial + 2, 'failed membership rolls back the new account');
  assert.equal(
    db.prepare("SELECT COUNT(*) AS n FROM participation WHERE session_id='rollback'").get().n,
    0,
  );
});
