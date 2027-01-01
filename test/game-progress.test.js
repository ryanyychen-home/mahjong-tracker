import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/server.js';
import {
  completedGameRanges,
  sessionCompletedGames,
  sessionIncompleteGames,
  gameBalanceWarnings,
} from '../public/game-progress.js';
import { gameSelector } from '../public/game-selector.js';
import { sessionBalanceWarning } from '../public/session-ui.js';

test('settlement identifies missing and partial games without aggregate participation counts', () => {
  const session = {
    recording_mode: 'ranges',
    total_rounds: 7,
    participants: Array.from({ length: 4 }, (_, i) => ({
      id: String(i),
      entries: [
        { start_game: 1, end_game: 2 },
        { start_game: 4, end_game: 4 },
        { start_game: 6, end_game: 6, rounds_played: i === 3 ? 3 : 4 },
        ...(i < 3 ? [{ start_game: 3, end_game: 3 }] : []),
      ],
    })),
  };
  assert.deepEqual(sessionIncompleteGames(session), [
    [3, 3],
    [5, 7],
  ]);
  assert.deepEqual(sessionIncompleteGames(session, 6), [
    [3, 3],
    [5, 6],
  ]);
  session.participants[3].entries.push({ start_game: 6, end_game: 6, rounds_played: 1 });
  // Duplicate/overlapping reports from one player do not fill their missing circle.
  assert.deepEqual(sessionIncompleteGames(session, 6), [
    [3, 3],
    [5, 6],
  ]);
  for (const player of session.participants) player.entries = [{ start_game: 2, end_game: 999999 }];
  session.total_rounds = 1000000;
  assert.deepEqual(sessionIncompleteGames(session), [
    [1, 1],
    [1000000, 1000000],
  ]);
  assert.deepEqual(sessionIncompleteGames(session, 500000), [[1, 1]]);
  assert.deepEqual(sessionIncompleteGames({ ...session, recording_mode: 'total' }), []);
});

test('balance warnings check completed games exactly, keeping combined reports intact', () => {
  const session = {
    recording_mode: 'ranges',
    participants: Array.from({ length: 4 }, (_, i) => ({
      id: String(i),
      entries: [
        { start_game: 1, end_game: 1, points: [100, -100, 0, 0][i] },
        { start_game: 2, end_game: 2, points: [100, -200, 0, 0][i] },
      ],
    })),
  };
  assert.deepEqual(gameBalanceWarnings(session), [{ start_game: 2, end_game: 2, points: -100n }]);
  assert.match(sessionBalanceWarning(session), /第 2 將已完成填寫，點數合計 −1 點/);
  session.participants[3].entries.pop();
  assert.equal(sessionBalanceWarning(session), ''); // Three reports do not trigger a warning.
  session.participants[3].entries = [{ start_game: 1, end_game: 2, points: 101 }];
  assert.deepEqual(gameBalanceWarnings(session), [{ start_game: 1, end_game: 2, points: 1n }]);
  assert.match(sessionBalanceWarning(session), /第 1–2 將已完成填寫，點數合計 \+0\.01 點/);
  session.participants[3].entries[0].points = 100;
  assert.equal(sessionBalanceWarning(session), ''); // No invented per-game split.
  session.participants[0].entries.push({ start_game: 3, end_game: 4, points: 500 });
  session.participants[1].entries.push({ start_game: 3, end_game: 3, points: -100 });
  session.participants[2].entries.push({ start_game: 3, end_game: 3, points: 0 });
  session.participants[3].entries.push({ start_game: 3, end_game: 3, points: 0 });
  assert.equal(sessionBalanceWarning(session), ''); // Game 4 is still missing reports.
  assert.equal(sessionBalanceWarning({ recording_mode: 'total' }), '');
});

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
  assert.doesNotMatch(blank, /value="1"\s+data-game-choice/);
  assert.doesNotMatch(blank, /value="2"\s+data-game-choice/);
  assert.match(blank, /value="3"\s+data-game-choice/);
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
