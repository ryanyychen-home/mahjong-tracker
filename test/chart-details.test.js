import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chartSessionDetails, toggleChartResults } from '../public/chart-details.js';

const session = {
  id: 's',
  date: '2026-12-05',
  title: '<Night>',
  participants: [
    { id: 'a', name: 'Alice', points: 0 },
    { id: 'b', name: 'Bob', points: 100 },
    { id: 'c', name: '<Claire>', points: -100 },
  ],
};
const amount = (n) => `points:${n}`;

test('details initially show only selected participants, including zero, with an inline expansion button', () => {
  const html = chartSessionDetails(session, new Set(['a', 'b', 'not-in-this-session']), 'b', {
    amount,
  });
  assert.match(html, /class="" ><dt>Alice<\/dt><dd>points:0/);
  assert.match(html, /class="chart-selected-player" ><dt>Bob/);
  assert.match(html, /data-chart-other-result hidden><dt>&lt;Claire&gt;/);
  assert.match(html, /aria-expanded="false" aria-controls="chart-session-results"/);
  assert.match(html, /顯示所有玩家成績/);
  assert.match(html, /2026-12-05/);
  assert.match(html, /&lt;Night&gt;/);
  assert.doesNotMatch(html, /not-in-this-session|<Claire>|<Night>/);
  assert.doesNotMatch(
    chartSessionDetails(session, new Set(['a', 'b', 'c']), 'b', { amount }),
    /data-chart-expand/,
  );
});

test('expand and collapse toggle other players without rebuilding the chart or its selection', () => {
  const rows = [{ hidden: true }, { hidden: true }];
  const attributes = { 'aria-expanded': 'false' };
  const button = {
    textContent: '',
    getAttribute: (n) => attributes[n],
    setAttribute: (n, v) => (attributes[n] = v),
    closest: () => ({ querySelectorAll: () => rows }),
  };
  toggleChartResults(button);
  assert.ok(rows.every((r) => !r.hidden));
  assert.equal(attributes['aria-expanded'], 'true');
  assert.equal(button.textContent, '只顯示已選玩家');
  toggleChartResults(button);
  assert.ok(rows.every((r) => r.hidden));
  assert.equal(attributes['aria-expanded'], 'false');
  assert.equal(button.textContent, '顯示所有玩家成績');
});
