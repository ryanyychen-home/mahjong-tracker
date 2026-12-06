import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  playerTotals,
  comparePlayers,
  settledSessions,
  trendTimeline,
  trendPointDetails,
  trendValues,
} from '../public/stats.js';

test('rankings sort all four metrics in either direction and place undefined win rates last', () => {
  const rows = [
    { id: 'a', name: 'A', points: 20, rounds: 4, wins: 1, losses: 2 },
    { id: 'b', name: 'B', points: 10, rounds: 1, wins: 1, losses: 0 },
    { id: 'c', name: 'C', points: 0, rounds: 8, wins: 0, losses: 0 },
  ];
  for (const [metric, descending, ascending] of [
    ['total', 'abc', 'cba'],
    ['average', 'bac', 'cab'],
    ['rounds', 'cab', 'bac'],
    ['win-rate', 'bac', 'abc'],
  ]) {
    assert.equal(
      rows
        .toSorted(comparePlayers(metric, 'descending'))
        .map((p) => p.id)
        .join(''),
      descending,
    );
    assert.equal(
      rows
        .toSorted(comparePlayers(metric, 'ascending'))
        .map((p) => p.id)
        .join(''),
      ascending,
    );
  }
});

test('chart positions follow actual dates and guides mark month starts with January year labels', () => {
  const sessions = ['2026-09-01', '2026-09-02', '2026-09-11'].map((date) => ({ date }));
  const timeline = trendTimeline(sessions);
  assert.equal(timeline.x(0), 55);
  assert.equal(timeline.x(1), 123);
  assert.equal(timeline.x(2), 735);
  assert.deepEqual(
    timeline.guides.map((g) => g.label),
    ['9月'],
  );
  const months = trendTimeline([{ date: '2026-11-01' }, { date: '2027-02-15' }]).guides;
  assert.deepEqual(
    months.map((g) => g.label),
    ['11月', '12月', '2027', '2月'],
  );
  assert.ok(months.every((g) => new Date(g.time).getUTCDate() === 1));
  assert.deepEqual(
    trendTimeline([{ date: '2026-11-23' }, { date: '2026-12-02' }]).guides.map((g) => g.label),
    ['12月'],
  );
  assert.deepEqual(trendTimeline([]).guides, []);
  assert.ok(Number.isFinite(trendTimeline([]).x(0)));
  assert.ok(Number.isFinite(trendTimeline([{ date: '2026-09-01' }]).x(0)));
});

test('chart starts with the first session result rather than an artificial zero', () => {
  const sessions = [400, -100, 0].map((points) => ({ participants: [{ id: 'a', points }] }));
  assert.deepEqual(trendValues(sessions, 'a'), [400, 300, 300]);
  assert.equal(trendValues(sessions, 'a').length, sessions.length);
  assert.deepEqual(trendValues([{ participants: [{ id: 'a', points: 0 }] }], 'a'), [0]);
});

test('chart point details distinguish daily changes, individual sessions, and cumulative points', () => {
  const sessions = [
    { id: 'first', date: '2026-09-01', participants: [{ id: 'a', points: 1000 }] },
    { id: 'second', date: '2026-09-02', participants: [{ id: 'a', points: 200 }] },
    { id: 'third', date: '2026-09-02', participants: [{ id: 'a', points: -500 }] },
    { id: 'zero', date: '2026-09-03', participants: [{ id: 'a', points: 0 }] },
  ];
  const point = trendPointDetails(sessions, 'a', 'second');
  assert.equal(point.session.date, '2026-09-02');
  assert.equal(point.points, 200);
  assert.equal(point.dayPoints, -300);
  assert.equal(point.daySessions, 2);
  assert.equal(point.cumulative, 1200);
  assert.equal(trendPointDetails(sessions, 'a', 'third').cumulative, 700);
  assert.equal(trendPointDetails(sessions, 'a', 'zero').dayPoints, 0);
  assert.equal(trendPointDetails(sessions, 'b', 'second'), null);
});
test('rankings use total participation denominator, exclude reopened sessions, and retain explicit zero', () => {
  const a = { id: 'a', name: '甲' },
    b = { id: 'b', name: '乙' },
    c = { id: 'c', name: '丙' };
  const state = {
    sessions: [
      {
        status: 'settled',
        participants: [
          { id: 'a', points: 1000, rounds: 1 },
          { id: 'b', points: -1000, rounds: 2 },
        ],
      },
      {
        status: 'settled',
        participants: [
          { id: 'a', points: -500, rounds: 9 },
          { id: 'b', points: 500, rounds: 1 },
          { id: 'c', points: 0, rounds: 2 },
        ],
      },
      { status: 'active', participants: [{ id: 'a', points: 999999, rounds: 1 }] },
    ],
  };
  let totals = [a, b, c].map((p) => playerTotals(state, p));
  assert.equal(totals[0].points, 500);
  assert.equal(totals[0].rounds, 10);
  assert.equal(totals[0].points / totals[0].rounds, 50);
  assert.equal(totals[2].count, 1);
  assert.equal(totals[0].wins, 1);
  assert.equal(totals[0].losses, 9);
  assert.equal(totals[0].wins / (totals[0].wins + totals[0].losses), 0.1);
  assert.equal(totals[2].wins, 0);
  assert.deepEqual(
    totals.sort(comparePlayers('average')).map((p) => p.id),
    ['a', 'c', 'b'],
  );
  assert.equal(playerTotals(state, { id: 'new' }).rounds, 0);
  assert.equal(playerTotals(state, { id: 'new' }).wins, 0);
  state.sessions[0].status = 'active';
  totals = [a, b, c].map((p) => playerTotals(state, p));
  assert.equal(totals[0].points, -500);
  assert.equal(totals[0].wins, 0);
  assert.equal(settledSessions(state).length, 1);
  assert.deepEqual(
    totals.sort(comparePlayers()).map((p) => p.id),
    ['b', 'c', 'a'],
  );
});

test('win rate counts games within each report, ignores zero games, and preserves historical attendance', () => {
  const state = {
    sessions: [
      {
        status: 'settled',
        participants: [
          {
            id: 'a',
            points: -100,
            rounds: 9,
            entries: [
              { start_game: 1, end_game: 3, points: 100 },
              { start_game: 4, end_game: 5, points: -200 },
              { start_game: 6, end_game: 9, points: 0 },
            ],
          },
        ],
      },
      {
        status: 'settled',
        participants: [
          {
            id: 'a',
            points: 100,
            rounds: 1,
            entries: [{ start_game: 1, end_game: 2, participation_rounds: 1, points: 100 }],
          },
        ],
      },
      { status: 'active', participants: [{ id: 'a', points: 100, rounds: 99 }] },
    ],
  };
  const total = playerTotals(state, { id: 'a' });
  assert.equal(total.wins, 4);
  assert.equal(total.losses, 2);
  assert.equal(total.rounds, 10);
  assert.equal(total.wins / (total.wins + total.losses), 2 / 3);
  const zero = playerTotals(
    {
      sessions: [
        {
          status: 'settled',
          participants: [
            { id: 'a', points: 0, rounds: 3, entries: [{ start_game: 1, end_game: 3, points: 0 }] },
          ],
        },
      ],
    },
    { id: 'a' },
  );
  assert.equal(zero.wins + zero.losses, 0);
});
