import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/server.js';

test('profile edits validate names and Zelle, retain identity/history/admin, and reject stale or wrong-profile writes', async (t) => {
  const password = 'profile-edit-test-password';
  const { server, db } = createApp({ dbPath: ':memory:', password, secure: false });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    server.close();
    db.close();
  });
  const origin = `http://127.0.0.1:${server.address().port}/api/`;
  const client = () => {
    let cookie = '';
    return async (path, body, status = 200) => {
      const response = await fetch(origin + path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { cookie, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (response.headers.has('set-cookie'))
        cookie = response.headers.get('set-cookie').split(';')[0];
      const value = await response.json();
      if (Array.isArray(status)) {
        assert.ok(status.includes(response.status), JSON.stringify(value));
        return { status: response.status, value };
      }
      assert.equal(response.status, status, JSON.stringify(value));
      return value;
    };
  };
  const alice = client(),
    bob = client(),
    another = client();
  await alice('players', { name: 'Alice', zelle: 'alice@example.com' });
  const aliceId = (await alice('state')).playerId;
  await bob('players', { name: 'Bob' });
  const bobId = (await bob('state')).playerId;
  await another('profile/update', { playerId: aliceId, name: 'Alice', zelle: '', version: 1 }, 400);
  await alice('admin/login', { password });
  await alice('sessions', { date: '2026-12-02', title: 'Profile history', totalRounds: 1 });
  const session = (await alice('state')).sessions[0];
  const path = `sessions/${session.id}`;
  await alice(path + '/join', {});
  await alice(path + '/result', { points: '0', startGame: 1, endGame: 1, version: 0 });
  await alice(path + '/settings', { totalRounds: 1, finalized: true, version: 0 });
  await alice(path + '/settle', { version: 1, acknowledgeWarning: true });
  const edit = {
    playerId: aliceId,
    name: 'Alice Chen',
    title: '  一二三四五六七  ',
    title_color: 'mint',
    zelle: '555-123-4567',
    version: 1,
  };
  await bob('profile/update', edit, 409);
  await alice('profile/update', { ...edit, name: ' ＢＯＢ ' }, 409);
  await alice('profile/update', { ...edit, name: '' }, 400);
  await alice('profile/update', { ...edit, name: 'a'.repeat(13) }, 400);
  await another('players', { name: 'a'.repeat(13) }, 400);
  await alice('profile/update', { ...edit, zelle: 'invalid' }, 400);
  assert.equal((await alice('state')).players.find((p) => p.id === aliceId).title, '');
  for (const title of ['一二三四五六七八', '🀄'.repeat(8), null, 123, 'a\0b']) {
    await alice('profile/update', { ...edit, title }, 400);
  }
  for (const title_color of ['red', '#123456', '', null, 123]) {
    await alice('profile/update', { ...edit, title_color }, 400);
  }
  await alice('profile/update', edit);
  let state = await alice('state');
  assert.equal(state.playerId, aliceId);
  assert.equal(state.admin, true);
  assert.equal(state.players.find((p) => p.id === aliceId).name, 'Alice Chen');
  assert.equal(state.players.find((p) => p.id === aliceId).version, 2);
  assert.equal(state.players.find((p) => p.id === aliceId).title, '一二三四五六七');
  assert.equal(state.players.find((p) => p.id === aliceId).title_color, 'mint');
  assert.equal(state.sessions[0].participants[0].title_color, 'mint');
  assert.equal((await alice('payments')).players.find((p) => p.id === aliceId).title_color, 'mint');
  assert.equal(state.sessions[0].participants[0].id, aliceId);
  assert.equal(state.sessions[0].participants[0].name, 'Alice Chen');
  assert.equal(state.sessions[0].participants[0].zelle, '555-123-4567');
  assert.equal(state.sessions[0].participants[0].title, '一二三四五六七');
  assert.equal(
    (await alice('payments')).players.find((p) => p.id === aliceId).title,
    '一二三四五六七',
  );
  await another('profile', { playerId: aliceId });
  await another('profile/update', edit, 409);
  // Both browsers have version 2; exactly one may update it.
  const responses = await Promise.all([
    alice('profile/update', { ...edit, zelle: 'new@example.com', version: 2 }, [200, 409]),
    another('profile/update', { ...edit, zelle: 'second@example.com', version: 2 }, [200, 409]),
  ]);
  assert.deepEqual(responses.map((response) => response.status).sort(), [200, 409]);
  await alice('profile', { playerId: bobId });
  await alice('profile/update', { ...edit, version: 3 }, 409);
  assert.equal((await alice('state')).admin, true);
  await another('profile/update', { ...edit, zelle: '', version: 3 });
  state = await another('state');
  assert.equal(state.players.find((p) => p.id === aliceId).zelle, '');
  assert.equal(state.players.length, 2);
  await another('profile/update', { ...edit, name: '一二三四五六七八九十甲乙', version: 4 });
  const latest = (await another('state')).players.find((p) => p.id === aliceId);
  // Older clients editing other fields must preserve an existing title.
  const { title, title_color, ...withoutTitle } = { ...edit, name: latest.name, version: 5 };
  await another('profile/update', withoutTitle);
  assert.equal((await another('state')).players.find((p) => p.id === aliceId).title, title.trim());
  assert.equal(
    (await another('state')).players.find((p) => p.id === aliceId).title_color,
    title_color,
  );
  await another('profile/update', { ...withoutTitle, title: '🀄'.repeat(7), version: 6 });
  assert.equal(
    (await another('state')).players.find((p) => p.id === aliceId).title,
    '🀄'.repeat(7),
  );
  await another('profile/update', { ...withoutTitle, title: '  ', version: 7 });
  assert.equal((await another('state')).players.find((p) => p.id === aliceId).title, '');
  let version = 8;
  for (const color of ['lavender', 'mint', 'sky', 'rose', 'peach', 'slate']) {
    await another('profile/update', {
      ...withoutTitle,
      title: '雀神',
      title_color: color,
      version: version++,
    });
    assert.equal((await another('state')).players.find((p) => p.id === aliceId).title_color, color);
  }
  // Undo must not overwrite an account change made in another tab.
  await alice('profile', { playerId: aliceId, expectedPlayerId: bobId });
  await alice('profile', { playerId: bobId, expectedPlayerId: bobId }, 409);
  assert.equal((await alice('state')).playerId, aliceId);
  await alice('profile', { playerId: bobId, expectedPlayerId: aliceId });
  // A first-time account choice can also be undone back to guest mode.
  await alice('profile', { playerId: null, expectedPlayerId: bobId });
  assert.equal((await alice('state')).playerId, null);
  assert.equal((await alice('state')).admin, true);
  await alice('profile', { playerId: aliceId, expectedPlayerId: null });
  assert.equal((await alice('state')).playerId, aliceId);
});
