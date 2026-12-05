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
  const editing = gameSelector(s, { ...p, start_game: 1, end_game: 2, entry_id: 'saved' });
  assert.doesNotMatch(editing, /disabled/);
  assert.match(editing, /value="1"[^>]*checked/);
  assert.match(editing, /共 2 將/);
  assert.equal(
    (
      gameSelector({ total_rounds: 1000000 }, { start_game: 999999, end_game: 999999 }).match(
        /type="checkbox"/g,
      ) || []
    ).length,
    8,
  );
  assert.match(gameSelector({}, {}), /第 1 將/);
});

test('changing pages preserves selections and checkbox edits produce the API range', () => {
  const container = { innerHTML: '' };
  const form = { dataset: {} };
  const fieldset = {
    dataset: { limit: '16', page: '0', selected: '[[8,8]]', occupied: '[]' },
    closest: () => form,
    querySelector: () => container,
  };
  form.querySelector = () => fieldset;
  const dispatch = (type, target) =>
    handleGameSelection({
      type,
      target: {
        closest: (selector) =>
          selector === '[data-game-choice]'
            ? type === 'change'
              ? target
              : null
            : type === 'click'
              ? target
              : null,
      },
    });
  dispatch('click', { dataset: { gamePage: '1' }, closest: () => fieldset });
  assert.equal(fieldset.dataset.selected, '[[8,8]]');
  assert.match(container.innerHTML, /第 9 將/);
  fieldset.querySelector = (selector) =>
    selector === '[data-game-choices]' ? container : { focus() {} };
  dispatch('change', { value: '9', checked: true, closest: () => fieldset });
  assert.deepEqual(gameRangeFromForm(form), { startGame: 8, endGame: 9 });
  assert.equal(form.dataset.dirty, 'true');
});
