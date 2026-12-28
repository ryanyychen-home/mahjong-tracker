import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import {
  gameSelector,
  toggleGame,
  selectedGameRange,
  handleGameSelection,
  gameRangeFromForm,
} from '../public/game-selector.js';

test('checkbox selection joins adjacent games, detects breaks and requires at least one game', () => {
  let selected = [[2, 2]];
  selected = toggleGame(selected, 3, true);
  selected = toggleGame(selected, 4, true);
  assert.deepEqual(selectedGameRange(selected), { startGame: 2, endGame: 4 });
  selected = toggleGame(selected, 3, false);
  assert.deepEqual(selected, [
    [2, 2],
    [4, 4],
  ]);
  assert.throws(() => selectedGameRange(selected), /連續/);
  selected = toggleGame(selected, 3, true);
  assert.deepEqual(selected, [[2, 4]]);
  assert.deepEqual(toggleGame(selected, 2, false), [[3, 4]]);
  assert.throws(() => selectedGameRange([]), /點選/);
  assert.deepEqual(toggleGame([[1, 1000000]], 500000, false), [
    [1, 499999],
    [500001, 1000000],
  ]);
});

test('new reports select no games; saved games are disabled and editing preserves the existing selection', () => {
  const s = { total_rounds: 4 };
  const p = { start_game: 3, end_game: 4, entries: [{ id: 'saved', start_game: 1, end_game: 2 }] };
  const html = gameSelector(s, p);
  assert.match(html, /value="1"[^>]*disabled/);
  assert.doesNotMatch(html, /\bchecked\b/);
  assert.doesNotMatch(html, /請選擇要記錄的將數/);
  assert.doesNotMatch(html, /value="5"/);
  assert.match(html, /type="checkbox" data-game-all/);
  assert.equal(
    new JSDOM(html).window.document.querySelector('[data-game-selection-label]').textContent,
    '記錄將數',
  );
  const editing = gameSelector(s, { ...p, start_game: 1, end_game: 2, entry_id: 'saved' });
  assert.equal(
    new JSDOM(editing).window.document.querySelector('[data-game-choice]:disabled'),
    null,
  );
  assert.match(editing, /value="1"[^>]*checked/);
  assert.match(editing, /共 2 將/);
  assert.equal(
    (
      gameSelector({ total_rounds: 1000000 }, { start_game: 999999, end_game: 999999 }).match(
        /\bdata-game-choice\b/g,
      ) || []
    ).length,
    12,
  );
  assert.match(gameSelector({}, {}), /第 1 將/);
  assert.doesNotMatch(gameSelector({}, {}), /value="2"\s+data-game-choice/);
});

test('checkbox edits preserve offscreen selections and produce the API range', () => {
  const dom = new JSDOM(`<form>${gameSelector({ total_rounds: 16 }, { id: 'p' })}</form>`);
  const form = dom.window.document.querySelector('form');
  const change = (selector, checked) => {
    const target = form.querySelector(selector);
    target.checked = checked;
    handleGameSelection({ type: 'change', target });
  };
  change('[data-game-choice][value="8"]', true);
  change('[data-game-choice][value="9"]', true);
  assert.deepEqual(gameRangeFromForm(form), { startGame: 8, endGame: 9, roundsPlayed: 4 });
  assert.equal(form.dataset.dirty, 'true');
  change('[data-game-all]', true);
  assert.deepEqual(gameRangeFromForm(form), { startGame: 1, endGame: 16, roundsPlayed: 4 });
  assert.equal(form.querySelector('[data-game-all]').checked, true);
  change('[data-game-all]', false);
  assert.throws(() => gameRangeFromForm(form), /點選/);
});

test('select all excludes saved and completed games and keeps the continuity check', () => {
  const completedReport = { start_game: 3, end_game: 3 };
  const session = {
    total_rounds: 6,
    participants: Array.from({ length: 4 }, (_, id) => ({ id, entries: [completedReport] })),
  };
  const participant = { entries: [{ id: 'saved', start_game: 1, end_game: 1 }] };
  const html = gameSelector(session, participant);
  const available = JSON.parse(html.match(/data-available="([^"]+)"/)[1]);
  assert.deepEqual(available, [
    [2, 2],
    [4, 6],
  ]);
  assert.throws(() => selectedGameRange(available), /連續/);
});

test('completed games disappear from the scrollable choices and editing keeps the current game', () => {
  const entries = [
    { start_game: 1, end_game: 15 },
    { start_game: 18, end_game: 20 },
  ];
  const session = {
    total_rounds: 28,
    participants: Array.from({ length: 4 }, (_, i) => ({ id: String(i), entries })),
  };
  const dom = new JSDOM(`<form>${gameSelector(session, { id: 'new' })}</form>`);
  const fieldset = dom.window.document.querySelector('[data-game-selector]');
  const visible = () =>
    [...fieldset.querySelectorAll('[data-game-choice]')].map((el) => Number(el.value));
  assert.deepEqual(visible(), [16, 17, 21, 22, 23, 24, 25, 26, 27, 28]);
  assert.ok(fieldset.querySelector('.game-selector-heading [data-game-scroll]'));
  const editing = new JSDOM(
    gameSelector(session, { id: 'p', entry_id: 'edit', start_game: 10, end_game: 10 }),
  );
  assert.ok(editing.window.document.querySelector('[data-game-choice][value="10"]:checked'));
  assert.equal(editing.window.document.querySelector('[data-game-choice][value="11"]'), null);
  const last = new JSDOM(
    gameSelector(
      {
        ...session,
        total_rounds: 1000000,
        participants: Array.from({ length: 4 }, (_, i) => ({
          id: String(i),
          entries: [{ start_game: 1, end_game: 999999 }],
        })),
      },
      {},
    ),
  );
  assert.equal(last.window.document.querySelectorAll('[data-game-choice]').length, 1);
  assert.equal(last.window.document.querySelector('[data-game-choice]').value, '1000000');
  assert.equal(last.window.document.querySelector('[data-game-scroll]'), null);
  const finished = new JSDOM(gameSelector({ ...session, total_rounds: 15 }, {}));
  assert.equal(finished.window.document.querySelector('[data-game-choice]'), null);
  assert.match(finished.window.document.body.textContent, /皆已完成/);
  assert.equal(finished.window.document.querySelector('[data-game-participation]').hidden, true);
});
