import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/server.js';
import { completedGameRanges, sessionCompletedGames } from '../public/game-progress.js';
import { gameSelector } from '../public/game-selector.js';

test('completion counts distinct players for each game across long and overlapping reports', () => {
  const entries = [
    { player_id: 'a', start_game: 1, end_game: 1000000 },
    { player_id: 'a', start_game: 1, end_game: 1000000 },
    { player_id: 'b', start_game: 1, end_game: 1000000 },
    { player_id: 'c', start_game: 1, end_game: 1000000 },
  ];
  assert.deepEqual(completedGameRanges(entries), []);
  entries.push({ player_id: 'd', start_game: 2, end_game: 3 });
  entries.push({ player_id: 'e', start_game: 4, end_game: 1000000 });
  assert.deepEqual(completedGameRanges(entries), [[2, 1000000]]);
});

test('four reporters complete each game atomically, reject additional players, and allow corrections and reopening', async (t) => {
  const password = 'game-progress-test-password';
  const { server, db } = createApp({ dbPath: ':memory:', password, secure: false });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    server.close();
    db.close();
  });
  const client = () => {
    let cookie = '';
    return async (path, body, expected = 200) => {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/api/${path}`, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { cookie, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (response.headers.has('set-cookie'))
        cookie = response.headers.get('set-cookie').split(';')[0];
      const data = await response.json();
      assert.ok([].concat(expected).includes(response.status), JSON.stringify(data));
      return { data, status: response.status };
    };
  };
  const admin = client(),
    players = Array.from({ length: 6 }, client),
    ids = [];
  await admin('admin/login', { password });
  for (const [i, call] of players.entries()) {
    await call('players', { name: `Player${i}` });
    ids.push((await call('state')).data.playerId);
  }
  await admin('sessions', {
    date: '2000-01-01',
    title: 'Completion test',
    totalRounds: 3,
    recordingMode: 'ranges',
  });
  const session = async () => (await admin('state')).data.sessions[0];
  const path = `sessions/${(await session()).id}`;
  for (const call of players) await call(path + '/join', {});
  const member = async (index) => (await session()).participants.find((p) => p.id === ids[index]);
  const save = async (index, startGame, endGame, extra = {}, expected = 200) =>
    players[index](
      path + '/result',
      {
        startGame,
        endGame,
        points: '0',
        note: 'Saved',
        version: (await member(index)).result_version || 0,
        ...extra,
      },
      expected,
    );
  for (let i = 0; i < 3; i++) await save(i, 1, 2);
  assert.deepEqual(sessionCompletedGames(await session()), []);
  const raced = await Promise.all([save(3, 1, 1, {}, [200, 409]), save(4, 1, 1, {}, [200, 409])]);
  assert.deepEqual(raced.map((r) => r.status).sort(), [200, 409]);
  const winner = raced[0].status === 200 ? 3 : 4,
    other = winner === 3 ? 4 : 3;
  assert.deepEqual(sessionCompletedGames(await session()), [[1, 1]]);
  await save(5, 2, 2);
  assert.deepEqual(sessionCompletedGames(await session()), [[1, 2]]);
  await save(other, 1, 3, {}, 409);
  assert.equal((await member(other)).entries.length, 0); // The entire combined report is rejected.
  await admin(
    path + '/result',
    { playerId: ids[other], startGame: 1, endGame: 1, points: '0', version: 0 },
    409,
  );
  const s = await session();
  const blank = gameSelector(s, { ...(await member(other)), start_game: '', end_game: '' });
  assert.match(blank, /value="1"[^>]*disabled/);
  assert.match(blank, /已完成/);
  assert.doesNotMatch(blank, /\bchecked\b/);
  const original = (await member(winner)).entries[0];
  const editing = gameSelector(s, {
    ...(await member(winner)),
    ...original,
    entry_id: original.id,
  });
  assert.match(editing, /value="1"[^>]*checked/);
  assert.doesNotMatch(editing, /value="1"[^>]*disabled/);
  await save(winner, 1, 1, { entryId: original.id, points: '5' });
  assert.equal((await member(winner)).points, 500);
  await players[winner](path + '/delete-range-result', {
    playerId: ids[winner],
    entryId: original.id,
    version: (await member(winner)).result_version,
  });
  assert.deepEqual(sessionCompletedGames(await session()), [[2, 2]]);
  await save(other, 1, 1);
  assert.deepEqual(sessionCompletedGames(await session()), [[1, 2]]);
  await admin(path + '/remove-player', {
    playerId: ids[other],
    version: (await session()).version,
    revision: (await session()).revision,
  });
  assert.deepEqual(sessionCompletedGames(await session()), [[2, 2]]);
  await save(winner, 1, 1);
  assert.deepEqual(sessionCompletedGames(await session()), [[1, 2]]);
});
