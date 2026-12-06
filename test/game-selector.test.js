import { test } from 'node:test';
import assert from 'node:assert/strict';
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
  assert.match(html, /class="game-selector-heading">\s*<span>這次記錄哪幾將？<\/span>\s*<label/);
  const editing = gameSelector(s, { ...p, start_game: 1, end_game: 2, entry_id: 'saved' });
  assert.doesNotMatch(editing, /disabled/);
  assert.match(editing, /value="1"[^>]*checked/);
  assert.match(editing, /共 2 將/);
  assert.equal(
    (
      gameSelector({ total_rounds: 1000000 }, { start_game: 999999, end_game: 999999 }).match(
        /\bdata-game-choice\b/g,
      ) || []
    ).length,
    8,
  );
  assert.match(gameSelector({}, {}), /第 1 將/);
  assert.doesNotMatch(gameSelector({}, {}), /value="2"/);
});

test('changing pages preserves selections and checkbox edits produce the API range', () => {
  const container = { innerHTML: '' };
  const form = { dataset: {} };
  const fieldset = {
    dataset: {
      limit: '16',
      page: '0',
      selected: '[[8,8]]',
      occupied: '[]',
      available: '[[1,16]]',
    },
    closest: () => form,
    querySelector: () => container,
  };
  form.querySelector = () => fieldset;
  const dispatch = (type, target) =>
    handleGameSelection({
      type,
      target: {
        closest: (selector) => (selector === target.selector ? target : null),
      },
    });
  dispatch('click', {
    selector: '[data-game-page]',
    dataset: { gamePage: '1' },
    closest: () => fieldset,
  });
  assert.equal(fieldset.dataset.selected, '[[8,8]]');
  assert.match(container.innerHTML, /第 9 將/);
  fieldset.querySelector = (selector) =>
    selector === '[data-game-choices]' ? container : { focus() {} };
  dispatch('change', {
    selector: '[data-game-choice]',
    value: '9',
    checked: true,
    closest: () => fieldset,
  });
  assert.deepEqual(gameRangeFromForm(form), { startGame: 8, endGame: 9 });
  assert.equal(form.dataset.dirty, 'true');

  dispatch('change', {
    selector: '[data-game-all]',
    checked: true,
    closest: () => fieldset,
  });
  assert.deepEqual(gameRangeFromForm(form), { startGame: 1, endGame: 16 });
  assert.match(container.innerHTML, /data-game-all checked/);
  dispatch('change', {
    selector: '[data-game-all]',
    checked: false,
    closest: () => fieldset,
  });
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
