import { test } from 'node:test';
import assert from 'node:assert/strict';
import { playerTotals, comparePlayers, settledSessions } from '../public/stats.js';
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
  assert.deepEqual(
    totals.sort(comparePlayers(true)).map((p) => p.id),
    ['a', 'c', 'b'],
  );
  assert.equal(playerTotals(state, { id: 'new' }).rounds, 0);
  state.sessions[0].status = 'active';
  totals = [a, b, c].map((p) => playerTotals(state, p));
  assert.equal(totals[0].points, -500);
  assert.equal(settledSessions(state).length, 1);
  assert.deepEqual(
    totals.sort(comparePlayers(false)).map((p) => p.id),
    ['b', 'c', 'a'],
  );
});
