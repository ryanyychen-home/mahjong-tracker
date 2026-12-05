import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chartPlayerOptions, chartPlayerSelector } from '../public/chart-players.js';

const players = [
  { id: 'a', name: 'Alice' },
  { id: 'b', name: 'Brian' },
  { id: 'g', name: 'Grace Y' },
  { id: 'j', name: 'Jeremy' },
  { id: 'm', name: 'Matt' },
  { id: 'p', name: 'Pei' },
  { id: 'u', name: 'UU' },
  { id: 'z', name: '<Zoe>' },
];
const options = { colors: ['blue', 'red'], dash: (i) => (i >= 2 ? '1 5' : 'none') };

test('empty search only shows selected players, with expandable compact selections', () => {
  const html = chartPlayerSelector(players, new Set(['g']), options);
  assert.match(html, /data-chart="g"/);
  assert.doesNotMatch(html, /data-chart="a"|data-chart="b"/);
  assert.match(html, /已選 1 人/);
  assert.match(html, /data-chart-search/);
  const all = new Set(players.map((p) => p.id));
  const compact = chartPlayerOptions(players, all, options);
  assert.equal((compact.match(/data-chart=/g) || []).length, 6);
  assert.match(compact, /顯示其餘已選玩家（2）/);
  assert.equal(
    (chartPlayerOptions(players, all, { ...options, expanded: true }).match(/data-chart=/g) || [])
      .length,
    8,
  );
});

test('search ignores case, full-width letters and outer spaces, preserving global line styles and numbers', () => {
  const html = chartPlayerOptions(players, new Set(), { ...options, query: '  ＧＲＡＣＥ  ' });
  assert.match(html, /data-chart="g"/);
  assert.doesNotMatch(html, /data-chart="a"/);
  assert.match(html, /stroke="blue"/); // Original index 2, not search-result index 0.
  assert.match(html, /stroke-dasharray="1 5"/);
  assert.match(html, /· 3/);
  assert.match(
    chartPlayerOptions(players, new Set(), { ...options, query: 'Nobody' }),
    /找不到符合/,
  );
  const escaped = chartPlayerOptions(players, new Set(['z']), options);
  assert.match(escaped, /&lt;Zoe&gt;/);
  assert.doesNotMatch(escaped, /<Zoe>/);
});

test('Select All state uses every eligible player even when search results show only one', () => {
  const html = chartPlayerSelector(players, new Set(players.map((p) => p.id)), {
    ...options,
    query: 'Grace',
  });
  assert.match(html, /data-chart-all aria-label="全選玩家" checked/);
  assert.match(html, /已選 8 人/);
  assert.equal((html.match(/data-chart=/g) || []).length, 1);
});
