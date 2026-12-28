import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createApp, parsePoints } from '../src/server.js';
import { gameResultService } from '../src/game-results.js';
import { sessionCompletedGames, gameParticipationRanges } from '../public/game-progress.js';
import { entryEquivalentGames } from '../public/game-participation.js';
import { gameSelector, handleGameSelection, gameRangeFromForm } from '../public/game-selector.js';
import { sessionGameCells } from '../public/session-games.js';
import { resultForm, pointsFromForm, mySessionResults } from '../public/session-ui.js';
import {
  playerTotals,
  playerGameRecords,
  playerGameStreaks,
  playerCurrentStreak,
  playerRankingPlaces,
  comparePlayers,
  playerSessionRecords,
  playerTableCompanionRankings,
} from '../public/stats.js';

test('substitutes fill 16 circles atomically, edits reopen capacity, and fractions settle normally', async (t) => {
  const password = 'partial-games-test-password';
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
      assert.ok([].concat(expected).includes(response.status), JSON.stringify(data));
      return { data, status: response.status };
    };
  };
  const admin = client(),
    players = Array.from({ length: 6 }, client),
    ids = [];
  await admin('admin/login', { password });
  for (const [index, call] of players.entries()) {
    await call('players', { name: `Substitute ${index}` });
    ids.push((await call('state')).data.playerId);
  }
  await admin('sessions', { date: '2000-01-01', title: 'Substitutions', totalRounds: 2 });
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
        version: (await member(index)).result_version || 0,
        ...extra,
      },
      expected,
    );
  for (let index = 0; index < 3; index++) await save(index, 1, 2);
  for (const roundsPlayed of [0, 5, 1.5, '2', null]) await save(3, 1, 1, { roundsPlayed }, 400);
  await save(3, 1, 2, { roundsPlayed: 2 }, 400);
  await save(3, 1, 1, { roundsPlayed: 1 });
  assert.equal((await member(3)).rounds, 0.25);
  assert.deepEqual(sessionCompletedGames(await session()), []);
  const overflow = await save(4, 1, 1, {}, 400);
  assert.match(overflow.data.error, /僅剩 3 圈/);
  await save(4, 1, 1, { roundsPlayed: 3 });
  assert.deepEqual(sessionCompletedGames(await session()), [[1, 1]]);
  assert.equal(
    (await session()).participants.filter((p) => p.entries.some((e) => e.start_game === 1)).length,
    5,
  );
  await save(5, 1, 1, { roundsPlayed: 1 }, 409);
  const entry = (await member(4)).entries[0];
  await save(4, 1, 1, { entryId: entry.id });
  assert.equal(
    (await member(4)).entries[0].rounds_played,
    3,
    'score-only corrections preserve partial attendance',
  );
  await save(4, 1, 1, { entryId: entry.id, roundsPlayed: 2 });
  assert.deepEqual(sessionCompletedGames(await session()), []);
  assert.equal((await member(4)).rounds, 0.5);
  const raced = await Promise.all([
    save(4, 1, 1, { entryId: entry.id, roundsPlayed: 3 }, [200, 400]),
    save(5, 1, 1, { roundsPlayed: 1 }, [200, 409]),
  ]);
  assert.equal(raced.filter((r) => r.status === 200).length, 1);
  assert.deepEqual(sessionCompletedGames(await session()), [[1, 1]]);
  await save(3, 2, 2, { roundsPlayed: 2 });
  await save(4, 2, 2, {}, 400);
  await save(5, 2, 2, { roundsPlayed: 2 });
  assert.deepEqual(sessionCompletedGames(await session()), [[1, 2]]);
  assert.equal((await member(3)).rounds, 0.75);
  const s = await session();
  assert.equal(
    s.participants.reduce((sum, p) => sum + p.rounds, 0),
    8,
  );
  await admin(path + '/settle', { version: s.version, revision: s.revision });
  assert.equal((await session()).status, 'settled');
  assert.equal((await admin('payments')).status, 200);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
});

test('participation sweeps retain long intervals and deduplicate a player without hiding partial capacity', () => {
  const full = ['a', 'b', 'c'].map((player_id) => ({
    player_id,
    start_game: 1,
    end_game: 1000000,
  }));
  const partial = { player_id: 'd', start_game: 2, end_game: 2, rounds_played: 1 };
  assert.deepEqual(gameParticipationRanges([...full, full[0], partial, partial]), [
    { start_game: 1, end_game: 1, rounds: 12 },
    { start_game: 2, end_game: 2, rounds: 13 },
    { start_game: 3, end_game: 1000000, rounds: 12 },
  ]);
  assert.equal(entryEquivalentGames({ start_game: 1, end_game: 1, rounds_played: 3 }), 0.75);
  assert.equal(entryEquivalentGames({ start_game: 1, end_game: 4, participation_rounds: 2 }), 2);
});

test('historical rotating reports remain correctable without allowing new over-capacity games', (t) => {
  const { db } = createApp({ dbPath: ':memory:', password: 'legacy-circles-test-password' });
  t.after(() => db.close());
  db.exec(
    "INSERT INTO sessions(id,date,title,total_rounds,recording_mode) VALUES ('s','2000-01-01','Historical',3,'ranges')",
  );
  for (let i = 0; i < 5; i++) {
    db.prepare('INSERT INTO players(id,name) VALUES (?,?)').run(`p${i}`, `Player ${i}`);
    db.prepare("INSERT INTO participation(session_id,player_id) VALUES ('s',?)").run(`p${i}`);
    db.prepare("INSERT INTO results(session_id,player_id,points,rounds) VALUES ('s',?,0,1)").run(
      `p${i}`,
    );
    db.prepare(
      "INSERT INTO game_results(id,session_id,player_id,start_game,end_game,points,participation_rounds) VALUES (?,'s',?,1,?,0,1)",
    ).run(`e${i}`, `p${i}`, i ? 3 : 2);
  }
  const service = gameResultService(db, parsePoints),
    session = db.prepare("SELECT * FROM sessions WHERE id='s'").get();
  db.exec('BEGIN IMMEDIATE');
  service.save(session, 'p0', {
    entryId: 'e0',
    startGame: 1,
    endGame: 2,
    points: '0',
    note: 'Corrected',
    version: 1,
  });
  assert.equal(db.prepare("SELECT rounds FROM results WHERE player_id='p0'").get().rounds, 1);
  assert.throws(
    () =>
      service.save(session, 'p0', {
        entryId: 'e0',
        startGame: 1,
        endGame: 3,
        points: '0',
        version: 2,
      }),
    /第 3 將已填滿/,
  );
  service.save(session, 'p0', {
    entryId: 'e0',
    startGame: 1,
    endGame: 1,
    roundsPlayed: 2,
    points: '0',
    version: 2,
  });
  db.exec('COMMIT');
  assert.equal(db.prepare("SELECT rounds FROM results WHERE player_id='p0'").get().rounds, 0.5);
});

test('partial participation weights win rates and averages, counts whole-game streaks, and cannot set game records', () => {
  const player = { id: 'a', name: 'Alice' };
  const entry = (game, points, rounds_played = 4) => ({
    start_game: game,
    end_game: game,
    points,
    rounds_played,
  });
  const entries = [
    entry(1, 3000, 1),
    entry(2, -1000, 3),
    entry(3, 50000, 2),
    entry(4, 1000),
    entry(5, 2000),
    entry(6, -500),
    entry(7, -100000, 1),
    entry(8, 0, 1),
  ];
  const result = {
    ...player,
    entries,
    points: entries.reduce((n, e) => n + e.points, 0),
    rounds: entries.reduce((n, e) => n + entryEquivalentGames(e), 0),
  };
  const state = {
    players: [player],
    sessions: [
      {
        id: 's',
        date: '2000-01-01',
        status: 'active',
        multiplier_units: 2500,
        participants: [result],
      },
    ],
  };
  const totals = playerTotals(state, player);
  assert.equal(totals.rounds, 5);
  assert.equal(totals.wins / (totals.wins + totals.losses), 11 / 19);
  assert.equal(totals.points, -45500);
  assert.equal(totals.money, -113750000n);
  assert.equal(totals.points / totals.rounds, -45500 / 5);
  assert.deepEqual(playerGameStreaks(state, 'a'), { win: 3, loss: 2 });
  assert.equal(playerCurrentStreak(state, 'a', 'game'), 0);
  result.entries.pop();
  result.rounds -= 0.25;
  assert.equal(playerCurrentStreak(state, 'a', 'game'), -2);
  const records = playerGameRecords(state, 'a');
  assert.equal(records.win.points, 2000);
  assert.equal(records.loss.points, -500);
  assert.equal(playerSessionRecords(state, 'a').loss.points, -45500);
  result.entries = result.entries.filter((e) => e.rounds_played < 4);
  assert.deepEqual(playerGameRecords(state, 'a'), { win: null, loss: null });
  const rows = [
    {
      id: 'a',
      name: 'Alice',
      points: 100,
      rounds: 0.25,
      wins: 0.25,
      losses: 0.75,
      money: 1000000n,
    },
    { id: 'b', name: 'Bob', points: 400, rounds: 1, wins: 1, losses: 3, money: 4000000n },
    { id: 'c', name: 'Claire', points: 200, rounds: 1, wins: 1, losses: 0, money: 2000000n },
  ];
  for (const metric of ['average', 'average-money', 'win-rate', 'rounds']) {
    const sorted = rows.toSorted(comparePlayers(metric));
    assert.equal(playerRankingPlaces(sorted, metric).length, 3);
    if (metric === 'average' || metric === 'average-money')
      assert.deepEqual(playerRankingPlaces(sorted, metric), [1, 1, 3]);
  }
});

test('partial-only table companions do not inflate shared participation or scores', () => {
  const players = [
    { id: 'a', name: 'Alice' },
    { id: 'b', name: 'Bob' },
  ];
  const state = {
    players,
    sessions: [
      {
        id: 's',
        status: 'active',
        participants: players.map((p, i) => ({
          ...p,
          points: i ? -100 : 100,
          rounds: i ? 1 : 0.25,
          entries: [
            { start_game: 1, end_game: 1, points: i ? -100 : 100, rounds_played: i ? 4 : 1 },
          ],
        })),
      },
    ],
  };
  const a = playerTableCompanionRankings(state, 'a').frequent[0];
  const b = playerTableCompanionRankings(state, 'b').frequent[0];
  assert.equal(a.games, 0.25);
  assert.equal(a.points, 100);
  assert.equal(b.games, 0.25);
  assert.equal(b.points, -25);
});

test('circle selector defaults to four, preserves edits, resets combined reports and labels partial cells', () => {
  const session = {
    total_rounds: 2,
    participants: [{ id: 'peer', entries: [{ start_game: 1, end_game: 1, rounds_played: 2 }] }],
  };
  const dom = new JSDOM(`<form>${gameSelector(session, { id: 'p' })}</form>`);
  const form = dom.window.document.querySelector('form');
  assert.equal(form.elements.roundsPlayed.value, '4');
  assert.equal(form.querySelector('[data-game-participation]').hidden, true);
  const disclosure = form.querySelector('[data-game-substitution]');
  const disclosureCheckbox = disclosure.querySelector('input');
  assert.equal(disclosure.textContent.trim(), '合打一將？');
  assert.equal(disclosureCheckbox.getAttribute('aria-expanded'), 'false');
  disclosureCheckbox.checked = true;
  handleGameSelection({ type: 'change', target: disclosureCheckbox });
  assert.equal(form.querySelector('[data-game-participation]').hidden, false);
  assert.equal(
    form.dataset.dirty,
    undefined,
    'opening the control alone does not modify the score',
  );
  assert.doesNotMatch(form.textContent, /\d+\/16 圈/);
  const choose = (game, checked) => {
    const target = form.querySelector(`[data-game-choice][value="${game}"]`);
    target.checked = checked;
    handleGameSelection({ type: 'change', target });
  };
  choose(1, true);
  form.elements.roundsPlayed.value = '2';
  assert.deepEqual(gameRangeFromForm(form), { startGame: 1, endGame: 1, roundsPlayed: 2 });
  choose(2, true);
  assert.equal(form.elements.roundsPlayed.value, '4');
  assert.equal(form.querySelector('[data-game-participation]').hidden, false);
  assert.equal(form.elements.roundsPlayed.disabled, true);
  assert.equal(form.querySelector('[data-game-participation-note]'), null);
  assert.deepEqual(gameRangeFromForm(form), { startGame: 1, endGame: 2, roundsPlayed: 4 });
  form.elements.roundsPlayed.value = '1';
  assert.throws(() => gameRangeFromForm(form), /單獨記錄/);
  choose(2, false);
  assert.equal(form.querySelector('[data-game-participation]').hidden, false);
  assert.equal(form.elements.roundsPlayed.disabled, false);
  const entry = { id: 'e', start_game: 1, end_game: 1, rounds_played: 2, points: 100 };
  const editing = new JSDOM(
    `<form>${gameSelector(session, { id: 'p', ...entry, entry_id: 'e', entries: [entry] })}</form>`,
  );
  assert.equal(editing.window.document.querySelector('select').value, '2');
  assert.equal(editing.window.document.querySelector('[data-game-participation]').hidden, false);
  assert.match(
    sessionGameCells({ entries: [entry] }, { start: 1, end: 1 }, { amount: String }),
    /<small>2 圈<\/small>/,
  );
});

test('compact score entry uses win/loss with zero points for ties, keeps notes visible, and omits money preview', () => {
  const dom = new JSDOM(
    resultForm(
      { id: 's', recording_mode: 'ranges', total_rounds: 4, multiplier_units: 2500 },
      { id: 'p', points: 0, note: 'Keep this note', entries: [] },
    ),
  );
  const form = dom.window.document.querySelector('form');
  assert.equal(form.querySelectorAll('[name="outcome"]').length, 1);
  assert.equal(form.elements.outcome.type, 'hidden');
  assert.ok(form.querySelector('[data-score-sign]'));
  assert.equal(form.querySelector('[name="outcome"][value="zero"]'), null);
  assert.equal(form.elements.magnitude.disabled, false);
  assert.equal(pointsFromForm(new dom.window.FormData(form)), '0');
  form.elements.outcome.value = 'loss';
  assert.equal(pointsFromForm(new dom.window.FormData(form)), '0');
  form.elements.magnitude.value = '25';
  assert.equal(pointsFromForm(new dom.window.FormData(form)), '-25');
  assert.equal(form.querySelector('.result-notes label').textContent, '心得');
  assert.equal(form.elements.note.closest('details'), null);
  assert.equal(form.elements.note.rows, 1);
  assert.match(form.elements.note.value, /Keep this note/);
  assert.equal(form.querySelector('.conversion'), null);
});

test('empty session totals use dashes consistently', () => {
  const html = mySessionResults(
    {
      id: 's',
      date: '2000-01-01',
      status: 'active',
      recording_mode: 'ranges',
      total_rounds: 1,
      participants: [{ id: 'p', points: null, rounds: null, entries: [] }],
    },
    { playerId: 'p' },
    { amount: String },
  );
  const dom = new JSDOM(html);
  assert.deepEqual(
    [...dom.window.document.querySelectorAll('.my-session-totals dd')].map((el) => el.textContent),
    ['—', '—'],
  );
});

test('shared-game checkbox follows its label, supports text clicks and explains multi-game attempts', () => {
  const dom = new JSDOM(`<form>${gameSelector({ total_rounds: 3 }, { id: 'p' })}</form>`);
  const doc = dom.window.document,
    form = doc.querySelector('form'),
    label = form.querySelector('[data-game-substitution]'),
    checkbox = label.querySelector('input');
  doc.addEventListener('click', handleGameSelection);
  doc.addEventListener('change', handleGameSelection);
  const choose = (game, checked) => {
    const target = form.querySelector(`[data-game-choice][value="${game}"]`);
    target.checked = checked;
    target.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  };
  assert.equal(label.lastElementChild, checkbox);
  assert.ok(
    form.querySelector('[data-game-viewport]').compareDocumentPosition(label) &
      dom.window.Node.DOCUMENT_POSITION_FOLLOWING,
  );
  assert.equal(checkbox.checked, false);
  choose(1, true);
  choose(2, true);
  label.click();
  assert.equal(checkbox.getAttribute('aria-disabled'), 'true');
  assert.equal(checkbox.disabled, false);
  assert.equal(checkbox.checked, false);
  assert.equal(form.querySelector('[data-game-participation]').hidden, true);
  const feedback = form.querySelector('[data-game-substitution-feedback]');
  assert.equal(feedback.hidden, false);
  assert.match(feedback.textContent, /只選一將/);
  choose(2, false);
  assert.equal(feedback.hidden, true);
  label.click();
  assert.equal(checkbox.checked, true);
  assert.equal(form.querySelector('[data-game-participation]').hidden, false);
  checkbox.click();
  assert.equal(checkbox.checked, false);
  assert.equal(form.querySelector('[data-game-participation]').hidden, true);
  dom.window.close();
});
