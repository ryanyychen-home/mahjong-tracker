import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  chartPlayerOptions,
  chartPlayerSelector,
  chartPlayerPicker,
  bindChartPlayerPicker,
} from '../public/chart-players.js';

const players = [
  { id: 'a', name: 'Alice' },
  { id: 'b', name: 'Brian' },
  { id: 'g', name: 'Grace Y' },
  { id: 'z', name: '<Zoe>' },
];
const style = { colors: ['blue', 'red'], dash: (i) => (i >= 2 ? '1 5' : 'none') };

test('the closed picker only shows selected players and the open picker shows the full list without focusing search', () => {
  const selection = new Set(['g']);
  const closed = chartPlayerSelector(players, selection, style);
  assert.match(closed, /選擇玩家（1）/);
  assert.match(closed, /Grace Y/);
  assert.doesNotMatch(closed, /Alice|type="search"/);
  const open = chartPlayerPicker(players, selection, style);
  assert.equal((open.match(/data-picker-player=/g) || []).length, 4);
  assert.match(open, /data-picker-cancel autofocus/);
  assert.match(open, /data-picker-player="g" aria-label="Grace Y" checked/);
  assert.match(open, /&lt;Zoe&gt;/);
  assert.doesNotMatch(open, /<Zoe>/);
});

test('search preserves checked choices and original chart colors and patterns', () => {
  const filtered = chartPlayerOptions(players, new Set(['g']), style, '  ＧＲＡＣＥ  ');
  assert.match(filtered, /data-picker-player="g" aria-label="Grace Y" checked/);
  assert.doesNotMatch(filtered, /Alice/);
  assert.match(filtered, /stroke="blue"/);
  assert.match(filtered, /stroke-dasharray="1 5"/);
  assert.match(chartPlayerOptions(players, new Set(), style, 'Nobody'), /找不到符合/);
});

test('search orders unchecked matches before checked matches and lists other selections once', () => {
  const selection = new Set(['a', 'z']);
  const ids = (html) =>
    Array.from(html.matchAll(/data-picker-player="([^"]+)"/g), (match) => match[1]);
  const results = chartPlayerOptions(players, selection, style, 'a');
  assert.deepEqual(ids(results), ['b', 'g', 'a', 'z']);
  assert.match(results, /已選取<\/p>[\s\S]*data-picker-player="z"/);
  const noMatches = chartPlayerOptions(players, selection, style, 'Nobody');
  assert.match(noMatches, /找不到符合[\s\S]*已選取/);
  assert.deepEqual(ids(noMatches), ['a', 'z']);
  assert.deepEqual(ids(chartPlayerOptions(players, selection, style)), ['a', 'b', 'g', 'z']);
});

test('selection is staged until Done, and Select All includes players outside the search', () => {
  const events = {};
  const control = () => ({
    addEventListener(type, handler) {
      this[type] = handler;
    },
  });
  const search = control(),
    list = control(),
    all = control(),
    done = control(),
    cancel = control(),
    count = {};
  const fields = [search, list, all, done, count, cancel];
  const names = [
    '#chart-picker-search',
    '[data-picker-list]',
    '[data-picker-all]',
    '[data-picker-apply]',
    '[data-picker-count]',
    '[data-picker-cancel]',
  ];
  list.querySelectorAll = () => [];
  const picker = {
    querySelector: (name) => fields[names.indexOf(name)],
    addEventListener: (type, handler) => (events[type] = handler),
  };
  const selected = new Set(['g']);
  let applied,
    cancelled = false;
  bindChartPlayerPicker(picker, players, selected, style, {
    cancel: () => (cancelled = true),
    apply: (value) => (applied = value),
  });
  search.value = 'Grace';
  search.input();
  assert.doesNotMatch(list.innerHTML, /Alice/);
  events.change({
    target: {
      matches: () => true,
      checked: false,
      dataset: { pickerPlayer: 'g' },
      ownerDocument: {},
    },
  });
  assert.doesNotMatch(list.innerHTML, /aria-label="Grace Y" checked/);
  assert.equal(count.textContent, '已選 0 人');
  all.checked = true;
  events.change({ target: all });
  assert.match(list.innerHTML, /已選取[\s\S]*aria-label="Alice" checked/);
  assert.equal(count.textContent, '已選 4 人');
  assert.deepEqual([...selected], ['g']);
  assert.equal(applied, undefined);
  done.click();
  assert.deepEqual([...applied], ['a', 'b', 'g', 'z']);
  cancel.click();
  assert.equal(cancelled, true);
});

test('fuzzy chart search groups nearby names, preserves selections and keeps original legend styles', () => {
  const roster = [
    { id: 'ryan', name: 'Ryan' },
    { id: 'other', name: 'Other' },
    { id: 'literal', name: 'Ryna' },
    { id: 'long', name: 'Ryna Chen' },
  ];
  const html = chartPlayerOptions(roster, new Set(['ryan', 'other']), style, 'Ryna');
  assert.ok(
    html.indexOf('data-picker-player="literal"') < html.indexOf('data-picker-player="long"'),
  );
  assert.ok(html.indexOf('data-picker-player="long"') < html.indexOf('相近姓名'));
  assert.ok(html.indexOf('相近姓名') < html.indexOf('data-picker-player="ryan"'));
  assert.ok(html.indexOf('data-picker-player="ryan"') < html.indexOf('已選取'));
  assert.equal((html.match(/data-picker-player="ryan"/g) || []).length, 1);
  assert.match(html, /data-picker-player="ryan"[^>]+checked/);
  assert.match(html, /已選取[\s\S]*data-picker-player="other"/);
  const fuzzyOnly = chartPlayerOptions(players, new Set(['g']), style, 'Grce');
  assert.match(
    fuzzyOnly,
    /相近姓名[\s\S]*stroke="blue"[\s\S]*stroke-dasharray="1 5"[\s\S]*Grace Y/,
  );
});
