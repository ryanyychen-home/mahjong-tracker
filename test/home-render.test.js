import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const home = source.slice(
  source.indexOf('function home() {'),
  source.indexOf('function sessionPage('),
);

test('home renders settled history at phone and desktop widths without missing variables', () => {
  const sessions = Array.from({ length: 8 }, (_, id) => ({ id, status: 'settled' }));
  for (const [wide, limit] of [
    [false, 3],
    [true, 6],
  ]) {
    const batches = [];
    const html = runInNewContext(`${home}; home()`, {
      Date,
      seasonalGreeting: { isActive: () => false },
      seasonalGreetingContent: () => '',
      document: { documentElement: { dataset: { season: 'default' } } },
      twoColumnSessions: { matches: wide },
      state: { sessions, players: [], admin: false },
      settled: () => sessions,
      sessionPhase: () => 'settled',
      sessionCard: () => '',
      amount: String,
      sessionHistory: (items) => {
        batches.push(items.length);
        return '<div>history</div>';
      },
    });
    assert.doesNotMatch(html, /<h2>進行中的牌局|<h2>已結算紀錄|session-separator/);
    assert.match(html, new RegExp(`查看較早的 ${8 - limit} 場牌局`));
    assert.deepEqual(batches, [limit, 8 - limit]);
  }
});

test('lobby divider appears only between nonempty active and settled sections', () => {
  for (const [activeCount, settledCount] of [
    [1, 1],
    [0, 1],
    [1, 0],
    [0, 0],
  ]) {
    const sessions = [
      ...Array.from({ length: activeCount }, (_, id) => ({ id: `live-${id}`, status: 'active' })),
      ...Array.from({ length: settledCount }, (_, id) => ({ id: `past-${id}`, status: 'settled' })),
    ];
    const html = runInNewContext(`${home}; home()`, {
      Date,
      seasonalGreeting: { isActive: () => false },
      seasonalGreetingContent: () => '',
      document: { documentElement: { dataset: { season: 'default' } } },
      twoColumnSessions: { matches: false },
      state: { sessions, players: [], admin: false },
      settled: () => sessions.filter((s) => s.status === 'settled'),
      sessionPhase: (s) => s.status,
      sessionCard: () => '<article>live</article>',
      sessionHistory: () => '<article>past</article>',
      amount: String,
    });
    assert.equal(html.includes('session-separator'), !!(activeCount && settledCount));
    assert.doesNotMatch(html, /<h2>進行中的牌局|<h2>已結算紀錄/);
    assert.equal(html.includes('還沒有牌局'), !activeCount && !settledCount);
  }
});
