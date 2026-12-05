import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  defaultChartRange,
  presetChartRange,
  validateChartRange,
  chartRangeData,
  chartRangeControls,
} from '../public/chart-range.js';

test('default range includes today plus the prior six calendar days, across month, leap and DST boundaries', () => {
  assert.deepEqual(defaultChartRange('2026-12-05'), { from: '2026-11-29', to: '2026-12-05' });
  assert.deepEqual(defaultChartRange('2024-03-10'), { from: '2024-03-04', to: '2024-03-10' });
  assert.deepEqual(defaultChartRange('2024-03-03'), { from: '2024-02-26', to: '2024-03-03' });
  assert.deepEqual(defaultChartRange('2027-01-05'), { from: '2026-12-30', to: '2027-01-05' });
});

test('quick choices cover 7, 14, 30 days or all recorded sessions and expose their selected state', () => {
  assert.deepEqual(presetChartRange('7', [], '2026-12-05'), {
    from: '2026-11-29',
    to: '2026-12-05',
  });
  assert.deepEqual(presetChartRange('30', [], '2026-12-05'), {
    from: '2026-11-06',
    to: '2026-12-05',
  });
  assert.deepEqual(
    presetChartRange('all', [{ date: '2026-12-01' }, { date: '2026-09-08' }], '2026-12-05'),
    { from: '2026-09-08', to: '2026-12-05' },
  );
  assert.deepEqual(presetChartRange('all', [], '2026-12-05'), {
    from: '2026-12-05',
    to: '2026-12-05',
  });
  assert.throws(() => presetChartRange('3'));
  const html = chartRangeControls(defaultChartRange('2026-12-05'));
  assert.equal((html.match(/data-chart-preset=/g) || []).length, 4);
  assert.match(html, /data-chart-preset="7" aria-pressed="true"/);
  assert.doesNotMatch(
    chartRangeControls(defaultChartRange('2026-12-05'), null),
    /aria-pressed="true"/,
  );
});

test('date filtering is inclusive and preserves cumulative balances from before the selected period', () => {
  const all = [
    { id: 'old', date: '2026-11-01', participants: [{ id: 'a', points: 1000 }] },
    { id: 'start', date: '2026-11-22', participants: [{ id: 'a', points: -200 }] },
    { id: 'same-day', date: '2026-11-22', participants: [{ id: 'a', points: 100 }] },
    { id: 'other', date: '2026-12-01', participants: [{ id: 'b', points: 500 }] },
    { id: 'end', date: '2026-12-05', participants: [{ id: 'a', points: 0 }] },
    { id: 'after', date: '2026-12-06', participants: [{ id: 'a', points: 100 }] },
  ];
  const data = chartRangeData(all, { from: '2026-11-22', to: '2026-12-05' });
  assert.deepEqual(
    data.sessions.map((s) => s.id),
    ['start', 'same-day', 'other', 'end'],
  );
  assert.deepEqual(data.values('a'), [800, 900, 900, 900]);
  assert.deepEqual(data.values('b'), [0, 0, 500, 500]);
  assert.equal(all.length, 6);
  assert.deepEqual(chartRangeData(all, { from: '2027-01-01', to: '2027-01-02' }).values('a'), []);
  assert.deepEqual(
    chartRangeData(all, { from: '2026-11-22', to: '2026-11-22' }).sessions.map((s) => s.id),
    ['start', 'same-day'],
  );
});

test('invalid dates and reversed ranges are rejected; controls expose two labelled date fields', () => {
  for (const range of [
    { from: '', to: '2026-12-05' },
    { from: '2026-02-30', to: '2026-12-05' },
    { from: '2026-12-06', to: '2026-12-05' },
  ])
    assert.throws(() => validateChartRange(range));
  const html = chartRangeControls(defaultChartRange('2026-12-05'));
  assert.match(html, /for="chart-date-from"/);
  assert.match(html, /value="2026-11-29"/);
  assert.match(html, /for="chart-date-to"/);
  assert.match(html, /value="2026-12-05"/);
});
