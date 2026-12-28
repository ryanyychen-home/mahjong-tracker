import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/server.js';
import { playerTotals } from '../public/stats.js';
import { nextGameEntry, gameResultLedger } from '../public/game-ranges.js';
import { resultForm, renderSession } from '../public/session-ui.js';
import { sessionChatShell } from '../public/session-chat.js';
import { playerNotes } from '../public/player-notes.js';

test('range reporting supports rotation, combined games, correction, concurrency and settlement', async (t) => {
  const password = 'range-test-password';
  const { server, db } = createApp({ dbPath: ':memory:', password, secure: false });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    server.close();
    db.close();
  });
  const client = () => {
    let cookie = '';
    return async (path, body, status = 200) => {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/api/${path}`, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { cookie, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (response.headers.has('set-cookie'))
        cookie = response.headers.get('set-cookie').split(';')[0];
      const data = await response.json();
      assert.ok([].concat(status).includes(response.status), JSON.stringify(data));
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
    title: 'Four games',
    totalRounds: 4,
    recordingMode: 'ranges',
  });
  const session = async () => (await admin('state')).data.sessions[0];
  const id = (await session()).id,
    path = `sessions/${id}`;
  for (const call of players.toReversed()) await call(path + '/join', {});
  const joinOrder = (await session()).participants.toSorted((a, b) => a.join_order - b.join_order);
  assert.deepEqual(
    joinOrder.map((p) => p.id),
    ids.toReversed(),
  );
  const member = async (index) => (await session()).participants.find((p) => p.id === ids[index]);
  const save = async (index, startGame, endGame, points, note = '', extra = {}, status = 200) =>
    players[index](
      path + '/result',
      {
        startGame,
        endGame,
        points,
        note,
        version: (await member(index)).result_version || 0,
        ...extra,
      },
      status,
    );
  await players[0](
    path + '/result',
    { playerId: ids[1], startGame: 1, endGame: 1, points: '0', version: 0 },
    403,
  );
  await save(0, 0, 1, '0', '', {}, 400);
  await save(0, 2, 1, '0', '', {}, 400);
  await save(0, 1, 5, '0', '', {}, 400);
  await save(0, 1, 1, '1.5', '', {}, 400);
  await save(0, 1, 1, '20', 'First game');
  await save(0, 1, 2, '1', '', {}, 400);
  await save(0, 3, 4, '-5', 'Back after a break');
  assert.equal(playerTotals((await admin('state')).data, { id: ids[0] }).points, 1500);
  assert.equal(
    (await admin('payments')).data.balances.find((p) => p.id === ids[0]).remainingMicros,
    '0',
  );
  assert.equal((await member(0)).points, 1500);
  assert.equal((await member(0)).rounds, 3);
  assert.equal((await member(0)).entries.length, 2);
  const staleVersion = (await member(0)).result_version;
  const first = (await member(0)).entries[0];
  await admin(path + '/result', {
    playerId: ids[0],
    entryId: first.id,
    startGame: 1,
    endGame: 1,
    points: '0',
    note: 'Edited first',
    version: staleVersion,
  });
  const zeroed = await member(0);
  assert.equal(zeroed.entries.find((entry) => entry.id === first.id).points, 0);
  assert.equal(zeroed.entries.length, 2, 'setting one game to zero retains both reports');
  assert.equal(zeroed.rounds, 3);
  await admin(path + '/result', {
    playerId: ids[0],
    entryId: first.id,
    startGame: 1,
    endGame: 1,
    points: '20',
    note: 'Edited first',
    version: zeroed.result_version,
  });
  await save(0, 1, 1, '10', '', { entryId: first.id, version: staleVersion }, 409);
  const saved = (await member(0)).entries[1];
  await admin(path + '/delete-range-result', {
    playerId: ids[0],
    entryId: saved.id,
    version: (await member(0)).result_version,
  });
  assert.equal((await member(0)).rounds, 1);
  assert.deepEqual(
    (await member(0)).entries.map((entry) => entry.id),
    [first.id],
  );
  assert.equal(
    (await member(0)).entries[0].points,
    2000,
    'deleting another report preserves the first game score',
  );
  assert.equal((await member(0)).entries[0].note, 'Edited first');
  await save(0, 3, 4, '-5', 'Returned');
  await admin(path + '/delete-range-result', {
    playerId: ids[0],
    entryId: first.id,
    version: (await member(0)).result_version,
  });
  const afterSingleGameRemoval = await member(0);
  assert.equal(afterSingleGameRemoval.entries.length, 1);
  assert.equal(afterSingleGameRemoval.entries[0].start_game, 3);
  assert.equal(afterSingleGameRemoval.entries[0].end_game, 4);
  assert.equal(afterSingleGameRemoval.entries[0].points, -500);
  assert.equal(afterSingleGameRemoval.entries[0].note, 'Returned');
  assert.equal(afterSingleGameRemoval.rounds, 2);
  await save(0, 1, 1, '20', 'Edited first');
  const concurrentVersion = (await member(1)).result_version || 0;
  const requests = await Promise.all([
    save(1, 1, 1, '-20', '', { version: concurrentVersion }, [200, 409]),
    save(1, 1, 1, '-20', '', { version: concurrentVersion }, [200, 409]),
  ]);
  assert.deepEqual(requests.map((r) => r.status).sort(), [200, 409]);
  await save(2, 2, 4, '5');
  await save(3, 1, 4, '0');
  await save(4, 1, 2, '2');
  await save(4, 3, 4, '-2');
  await admin(path + '/settings', { version: 0, totalRounds: 3, finalized: true }, 400);
  await admin(path + '/settings', { version: 0, totalRounds: 4, finalized: true });
  await admin(path + '/settle', { version: 1 }, 400); // sixth player has no entry
  await save(5, 2, 2, '1');
  await admin(path + '/settle', { version: 1 }, 400); // unbalanced
  await save(5, 2, 2, '0', '', { entryId: (await member(5)).entries[0].id });
  await admin(path + '/settle', { version: 1 });
  const state = (await admin('state')).data;
  assert.equal(playerTotals(state, { id: ids[0] }).points, 1500);
  assert.equal(playerTotals(state, { id: ids[0] }).rounds, 3);
  assert.equal(playerNotes(state.sessions, ids[0]).length, 2);
  await save(0, 2, 2, '0', '', {}, 409);
  await admin(path + '/reopen', { version: 2 });
  assert.equal(playerTotals((await admin('state')).data, { id: ids[0] }).count, 1);
  await players[0](path + '/delete-result', {
    playerId: ids[0],
    version: (await member(0)).result_version,
  });
  assert.equal((await member(0)).points, null);
  assert.equal(playerTotals((await admin('state')).data, { id: ids[0] }).count, 0);
  assert.deepEqual((await member(0)).entries, []);
  await players[0](path + '/leave', {
    playerId: ids[0],
    version: 3,
    revision: (await session()).revision,
  });
  await players[0](path + '/join', {});
  assert.deepEqual((await member(0)).entries, []);
  await save(0, 1, 1, '0');
  const futureVersion = (await member(0)).result_version;
  await admin(path + '/remove-player', {
    playerId: ids[0],
    version: 3,
    revision: (await session()).revision,
  });
  await players[0](path + '/join', {});
  assert.equal((await member(0)).result_version, futureVersion + 1);
  assert.deepEqual((await member(0)).entries, []);
  await admin('sessions', {
    date: '2099-01-01',
    title: 'Future',
    totalRounds: 4,
    recordingMode: 'ranges',
  });
  const future = (await admin('state')).data.sessions.at(-1);
  await players[0](`sessions/${future.id}/join`, {});
  await players[0](
    `sessions/${future.id}/result`,
    { startGame: 1, endGame: 1, points: '0', version: 0 },
    400,
  );
});

test('range forms, ledgers and notes distinguish per-range results from session totals', () => {
  const s = {
    id: 's',
    recording_mode: 'ranges',
    status: 'active',
    total_rounds: 4,
    multiplier_units: 2500,
  };
  const p = {
    id: 'p',
    name: 'Player',
    points: 1500,
    rounds: 3,
    result_version: 2,
    entries: [
      { id: 'a', start_game: 1, end_game: 1, points: 2000, note: 'First' },
      { id: 'b', start_game: 3, end_game: 4, points: -500, note: 'Returned' },
    ],
  };
  const next = nextGameEntry(s, p);
  assert.equal(next.start_game, '');
  assert.equal(next.end_game, '');
  assert.equal(next.points, null);
  const form = resultForm(s, next);
  assert.match(form, /name="selectedGame"/);
  assert.match(form, /這次記錄哪幾將/);
  assert.doesNotMatch(form, /name="startGame"|name="endGame"/);
  assert.doesNotMatch(form, /name="rounds"/);
  assert.doesNotMatch(form, /data-game-choice checked/);
  assert.doesNotMatch(gameResultLedger(s, p, { amount: String }), /要更正已填寫的成績/);
  assert.match(gameResultLedger(s, p, { amount: String }), /第 3–4 將/);
  const newestFirst = gameResultLedger(s, p, { amount: String });
  assert.ok(
    newestFirst.indexOf('data-result-row="b"') < newestFirst.indexOf('data-result-row="a"'),
  );
  assert.equal(p.entries[0].id, 'a');
  s.participants = [p];
  const chat = sessionChatShell(s, { playerId: 'p' });
  assert.match(chat, /First/);
  assert.match(chat, /Returned/);
  assert.match(chat, /第 4 將/);
});

test('players manage inline records while admin actions are above the consolidated table', () => {
  const s = {
    id: 'session',
    date: '2000-01-01',
    status: 'active',
    recording_mode: 'ranges',
    total_rounds: 4,
    base_units: 300,
    tai_units: 100,
    multiplier_units: 2500,
    participants: [
      { id: 'me', name: 'Me', points: 100, rounds: 1, entries: [] },
      { id: 'other', name: 'Other', points: -100, rounds: 1, entries: [] },
    ],
  };
  const state = { playerId: 'me', admin: false, sessions: [s] };
  const html = renderSession(s, state, { amount: String });
  assert.match(html, /我的成績/);
  assert.match(html, /my-score-editor/);
  assert.equal((html.match(/data-action="edit-result"/g) || []).length, 0);
  assert.doesNotMatch(html, /participant-result-actions|data-action="delete-result"/);
  const admin = renderSession(s, { ...state, admin: true }, { amount: String });
  assert.equal((admin.match(/data-action="pick-edit-result"/g) || []).length, 1);
  assert.equal((admin.match(/data-action="pick-delete-result"/g) || []).length, 0);
  assert.doesNotMatch(admin, /participant-result-actions/);
  // Editing/deleting remains available inside the management popup.
  assert.match(
    gameResultLedger(
      s,
      { ...s.participants[0], entries: [{ id: 'entry', start_game: 1, end_game: 1, points: 100 }] },
      { amount: String },
    ),
    /data-action="delete-range-result"/,
  );
  assert.match(
    resultForm({ ...s, recording_mode: 'total' }, s.participants[0]),
    /data-action="delete-result"/,
  );
});
