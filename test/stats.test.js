import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  playerTotals,
  sortPlayerHistory,
  playerGameStreaks,
  playerGameRecords,
  playerSessionRecords,
  playerSessionStreaks,
  playerCurrentStreak,
  playerTableCompanions,
  playerTableCompanionRankings,
  playerCompanionRoles,
  comparePlayers,
  playerRankingPlaces,
  settledSessions,
  rankingSessions,
  trendTimeline,
  trendPointDetails,
  trendValues,
} from '../public/stats.js';

test('session streaks are chronological, include reported live results, and are broken by ties', () => {
  const session = (id, points, extra = {}) => ({
    id,
    date: `2026-12-${id}`,
    status: 'settled',
    participants: [{ id: 'a', points, rounds: 4 }],
    ...extra,
  });
  const state = {
    sessions: [
      session('01', 100),
      session('02', 100),
      session('03', -100),
      session('04', 100),
      session('05', 100),
      session('06', 100),
      session('07', 0),
      session('08', 100),
      session('09', -100),
      session('10', -100),
      session('11', 100, { status: 'active' }),
      session('12', 100, { deleted_at: '2026-12-15' }),
      session('13', 100, { participants: [{ id: 'b', points: 100, rounds: 1 }] }),
      session('14', -100),
    ],
  };
  assert.deepEqual(playerSessionStreaks(state, 'a'), { win: 3, loss: 2 });
  assert.deepEqual(playerSessionStreaks({ sessions: state.sessions.toReversed() }, 'a'), {
    win: 3,
    loss: 2,
  });
  assert.deepEqual(playerSessionStreaks(state, 'missing'), { win: 0, loss: 0 });
  const rows = [
    { id: 'a', name: 'A', streaks: { win: 3, loss: 1 } },
    { id: 'b', name: 'B', streaks: { win: 2, loss: 4 } },
    { id: 'c', name: 'C', streaks: { win: 0, loss: 0 } },
  ];
  assert.deepEqual(
    rows.toSorted(comparePlayers('win-streak')).map((p) => p.id),
    ['a', 'b', 'c'],
  );
  assert.deepEqual(
    rows.toSorted(comparePlayers('loss-streak')).map((p) => p.id),
    ['b', 'a', 'c'],
  );
  assert.deepEqual(
    rows.toSorted(comparePlayers('loss-streak', 'ascending')).map((p) => p.id),
    ['c', 'a', 'b'],
  );
});

test('table companions count shared reported games and use personal total results after one game', () => {
  const players = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({ id, name: id.toUpperCase() }));
  let serial = 0;
  const session = (points, peers, extra = {}) => ({
    id: String(serial++),
    date: '2026-12-15',
    status: 'settled',
    participants: [
      { id: 'a', points, rounds: 4 },
      ...peers.map((id) => ({ id, points: -points, rounds: 4 })),
    ],
    ...extra,
  });
  const state = {
    players,
    sessions: [
      session(100, ['b', 'f']),
      session(200, ['b', 'f']),
      session(300, ['b', 'f']),
      session(-100, ['b']),
      session(-100, ['c']),
      session(-200, ['c']),
      session(-300, ['c']),
      session(90000, ['d']),
      session(90000, ['d']),
      session(999999, ['d'], { status: 'active' }),
      session(-999999, ['c'], { deleted_at: '2026-12-15' }),
      session(0, ['e']),
      session(0, ['e']),
      session(0, ['e']),
    ],
  };
  const before = structuredClone(state);
  const records = playerTableCompanions(state, 'a');
  assert.equal(records.frequent.player.id, 'b');
  assert.equal(records.frequent.games, 16);
  assert.equal(records.blessing.player.id, 'd');
  assert.equal(records.blessing.points, 1179999);
  assert.equal(records.blessing.games, 12);
  assert.equal(records.nemesis.player.id, 'c');
  assert.equal(records.nemesis.points, -600);
  assert.deepEqual(playerTableCompanions(state, 'missing'), {
    frequent: null,
    blessing: null,
    nemesis: null,
  });
  assert.deepEqual(
    playerTableCompanions({ ...state, sessions: state.sessions.toReversed() }, 'a'),
    records,
  );
  assert.deepEqual(state, before);
});

test('dollar averages sort by exact money per game rather than cumulative money', () => {
  const rows = [
    { id: 'a', name: 'A', money: 100000000n, rounds: 4 },
    { id: 'b', name: 'B', money: 90000000n, rounds: 1 },
    { id: 'c', name: 'C', money: -50000000n, rounds: 2 },
  ];
  assert.deepEqual(
    rows.toSorted(comparePlayers('average-money')).map((p) => p.id),
    ['b', 'a', 'c'],
  );
  assert.deepEqual(
    rows.toSorted(comparePlayers('average-money', 'ascending')).map((p) => p.id),
    ['c', 'a', 'b'],
  );
});

test('profile records use reported session totals, exclude invalid results, and break ties by latest session', () => {
  const session = (id, points, options = {}) => ({
    id,
    date: '2026-12-15',
    status: 'settled',
    participants: [{ id: 'a', points, rounds: 4 }],
    ...options,
  });
  const state = {
    sessions: [
      session('earlier-win', 25000, { date: '2026-12-14' }),
      session('new-win', 25000),
      session('segments', 10000, {
        participants: [
          { id: 'a', points: 10000, rounds: 4, entries: [{ points: 100000 }, { points: -90000 }] },
        ],
      }),
      session('loss', -40000),
      session('smaller-loss', -20000),
      session('active-win', 900000, { status: 'active' }),
      session('deleted-loss', -900000, { deleted_at: '2026-12-15' }),
      session('zero', 0),
      session('missing', null),
      session('invalid', 1.5),
      session('no-rounds', 999999, { participants: [{ id: 'a', points: 999999, rounds: 0 }] }),
      session('other-player', 999999, { participants: [{ id: 'b', points: 999999, rounds: 4 }] }),
    ],
  };
  const before = structuredClone(state);
  const records = playerSessionRecords(state, 'a');
  assert.equal(records.win.session.id, 'active-win');
  assert.equal(records.win.points, 900000);
  assert.equal(records.win.rounds, 4);
  assert.equal(records.loss.session.id, 'loss');
  assert.equal(records.loss.points, -40000);
  assert.deepEqual(playerSessionRecords({ sessions: state.sessions.toReversed() }, 'a'), records);
  assert.deepEqual(playerSessionRecords(state, 'missing-player'), { win: null, loss: null });
  assert.deepEqual(playerSessionRecords({ sessions: [session('zero', 0)] }, 'a'), {
    win: null,
    loss: null,
  });
  assert.equal(playerSessionRecords({ sessions: [session('only-loss', -100)] }, 'a').win, null);
  state.sessions.find((s) => s.id === 'loss').status = 'active';
  assert.equal(playerSessionRecords(state, 'a').loss.session.id, 'loss');
  state.sessions.find((s) => s.id === 'loss').status = 'settled';
  assert.deepEqual(state, before);
});

test('session record rankings sort by magnitude and keep missing records last in both directions', () => {
  const rows = [
    { id: 'a', name: 'A', sessionRecords: { win: { points: 100 }, loss: { points: -400 } } },
    { id: 'b', name: 'B', sessionRecords: { win: { points: 200 }, loss: { points: -200 } } },
    { id: 'c', name: 'C', sessionRecords: { win: null, loss: { points: -800 } } },
    { id: 'd', name: 'D', sessionRecords: { win: null, loss: null } },
  ];
  for (const [metric, descending, ascending] of [
    ['max-win', 'bacd', 'abcd'],
    ['max-loss', 'cabd', 'bacd'],
  ]) {
    assert.equal(
      rows
        .toSorted(comparePlayers(metric))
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
  assert.deepEqual(
    rows.map((p) => p.id),
    ['a', 'b', 'c', 'd'],
  );
});

test('dollar rankings use each session multiplier and can differ from point rankings', () => {
  const players = [
    { id: 'a', name: 'A' },
    { id: 'b', name: 'B' },
  ];
  const state = {
    sessions: [
      {
        status: 'settled',
        multiplier_units: 2500,
        participants: [
          { id: 'a', points: 10000, rounds: 1 },
          { id: 'b', points: -10000, rounds: 1 },
        ],
      },
      {
        status: 'settled',
        multiplier_units: 10000,
        participants: [
          { id: 'a', points: -5000, rounds: 1 },
          { id: 'b', points: 5000, rounds: 1 },
        ],
      },
    ],
  };
  const rows = players.map((player) => playerTotals(state, player));
  assert.equal(rows[0].money, -25000000n);
  assert.equal(rows[1].money, 25000000n);
  assert.deepEqual(
    rows.toSorted(comparePlayers('total')).map((p) => p.id),
    ['a', 'b'],
  );
  assert.deepEqual(
    rows.toSorted(comparePlayers('total-money')).map((p) => p.id),
    ['b', 'a'],
  );
  assert.deepEqual(
    rows.toSorted(comparePlayers('total-money', 'ascending')).map((p) => p.id),
    ['a', 'b'],
  );
});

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
test('rankings include active and reopened scores, use reported participation, and retain explicit zero', () => {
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
      {
        status: 'active',
        participants: [
          { id: 'a', points: 500, rounds: 2 },
          { id: 'c', points: null, rounds: null },
        ],
      },
      {
        status: 'active',
        deleted_at: '2026-12-12',
        participants: [{ id: 'a', points: 999999, rounds: 1 }],
      },
    ],
  };
  let totals = [a, b, c].map((p) => playerTotals(state, p));
  assert.equal(totals[0].points, 1000);
  assert.equal(totals[0].rounds, 12);
  assert.equal(totals[0].points / totals[0].rounds, 1000 / 12);
  assert.equal(totals[2].count, 1);
  assert.equal(totals[0].wins, 3);
  assert.equal(totals[0].losses, 9);
  assert.equal(totals[0].wins / (totals[0].wins + totals[0].losses), 0.25);
  assert.equal(totals[2].wins, 0);
  assert.deepEqual(
    totals.sort(comparePlayers('average')).map((p) => p.id),
    ['a', 'c', 'b'],
  );
  assert.equal(playerTotals(state, { id: 'new' }).rounds, 0);
  assert.equal(playerTotals(state, { id: 'new' }).wins, 0);
  state.sessions[0].status = 'active';
  totals = [a, b, c].map((p) => playerTotals(state, p));
  assert.equal(totals[0].points, 1000);
  assert.equal(totals[0].wins, 3);
  assert.equal(settledSessions(state).length, 1);
  assert.deepEqual(
    totals.sort(comparePlayers()).map((p) => p.id),
    ['a', 'c', 'b'],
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
      { status: 'active', participants: [{ id: 'a', points: 100, rounds: 2 }] },
    ],
  };
  const total = playerTotals(state, { id: 'a' });
  assert.equal(total.wins, 6);
  assert.equal(total.losses, 2);
  assert.equal(total.rounds, 12);
  assert.equal(total.wins / (total.wins + total.losses), 0.75);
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

test('live statistics follow reports, edits, settlement and deletion without counting unreported players', () => {
  const player = { id: 'a', name: 'Alice' };
  const participant = { id: 'a', points: null, rounds: null, entries: [] };
  const session = { id: 'live', date: '2026-12-12', status: 'active', participants: [participant] };
  const state = { sessions: [session] };
  assert.equal(rankingSessions(state).length, 0);
  assert.equal(playerTotals(state, player).count, 0);
  Object.assign(participant, {
    points: 0,
    rounds: 1,
    entries: [{ start_game: 1, end_game: 1, points: 0 }],
  });
  assert.equal(playerTotals(state, player).count, 1);
  assert.equal(playerTotals(state, player).rounds, 1);
  Object.assign(participant, {
    points: 12300,
    entries: [{ start_game: 1, end_game: 1, points: 12300 }],
  });
  assert.equal(playerTotals(state, player).wins, 1);
  assert.deepEqual(trendValues(rankingSessions(state), player.id), [12300]);
  participant.points = -32100;
  participant.entries[0].points = -32100;
  assert.equal(playerTotals(state, player).points, -32100);
  assert.equal(playerTotals(state, player).losses, 1);
  assert.equal(playerTotals(state, player).wins, 0);
  session.status = 'settled';
  assert.equal(playerTotals(state, player).points, -32100);
  session.status = 'active';
  assert.equal(playerTotals(state, player).points, -32100);
  Object.assign(participant, { points: null, rounds: null, entries: [] });
  assert.equal(playerTotals(state, player).count, 0);
  assert.equal(rankingSessions(state).length, 0);
});

test('per-game streaks weight grouped reports and records divide by games reported', () => {
  const session = (id, result, extra = {}) => ({
    id,
    date: `2026-12-${id}`,
    status: 'settled',
    participants: [{ id: 'a', ...result }],
    ...extra,
  });
  const state = {
    sessions: [
      session('01', { points: 600, rounds: 3 }),
      session('02', {
        points: -300,
        rounds: 5,
        entries: [
          { start_game: 3, end_game: 5, points: -900 },
          { start_game: 1, end_game: 2, points: 600 },
        ],
      }),
      session('03', { points: -400, rounds: 2 }),
      session('04', { points: 0, rounds: 1 }),
      session('05', { points: 200, rounds: 1 }),
      session('06', { points: 999999, rounds: 1 }, { status: 'active' }),
    ],
  };
  assert.deepEqual(playerGameStreaks(state, 'a'), { win: 5, loss: 5 });
  const records = playerGameRecords(state, 'a');
  assert.equal(records.win.session.id, '06');
  assert.equal(records.win.points / records.win.rounds, 999999);
  assert.equal(records.loss.points / records.loss.rounds, -300);
  assert.deepEqual(playerGameRecords(state, 'missing'), { win: null, loss: null });
});

test('current streak uses latest reported personal sessions and stops at a tie or reversal', () => {
  const session = (date, points, extra = {}) => ({
    id: date,
    date,
    status: 'settled',
    participants: [{ id: 'a', points, rounds: 2 }],
    ...extra,
  });
  const sessions = [
    session('01', 100),
    session('02', -100),
    session('03', -200),
    session('04', 900, { status: 'active' }),
    session('05', 900, { deleted_at: 'yes' }),
    session('06', 900, { participants: [{ id: 'b', points: 900, rounds: 1 }] }),
  ];
  assert.equal(playerCurrentStreak({ sessions }, 'a'), 1);
  assert.equal(playerCurrentStreak({ sessions: sessions.toReversed() }, 'a'), 1);
  assert.equal(playerCurrentStreak({ sessions: [...sessions, session('07', 0)] }, 'a'), 0);
  assert.equal(playerCurrentStreak({ sessions: [...sessions, session('07', 100)] }, 'a'), 2);
  assert.equal(playerCurrentStreak({ sessions }, 'missing'), 0);
});

test('table companion stats count only overlapping reported games and prorate grouped results', () => {
  const result = (id, entries) => ({
    id,
    entries,
    points: entries.reduce((sum, e) => sum + e.points, 0),
    rounds: entries.reduce((sum, e) => sum + e.end_game - e.start_game + 1, 0),
  });
  const state = {
    players: ['a', 'b', 'c'].map((id) => ({ id, name: id })),
    sessions: [
      {
        id: 'overlap',
        status: 'settled',
        participants: [
          result('a', [{ start_game: 1, end_game: 4, points: 800 }]),
          result('b', [{ start_game: 2, end_game: 4, points: -600 }]),
          result('c', [{ start_game: 5, end_game: 8, points: 100 }]),
        ],
      },
    ],
  };
  const records = playerTableCompanions(state, 'a');
  assert.equal(records.frequent.player.id, 'b');
  assert.equal(records.frequent.games, 3);
  assert.equal(records.blessing.points, 600);
  assert.equal(records.blessing.games, 3);
  assert.equal(records.nemesis, null);
});

test('blessing and nemesis use total shared-game results rather than averages', () => {
  const session = (id, peer, points, rounds) => ({
    id,
    status: 'settled',
    participants: [
      { id: 'a', points, rounds },
      { id: peer, points: -points, rounds },
    ],
  });
  const state = {
    players: ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, name: id })),
    sessions: [
      session('1', 'b', 600, 3),
      session('2', 'c', 900, 9),
      session('3', 'd', -600, 3),
      session('4', 'e', -900, 9),
    ],
  };
  const result = playerTableCompanions(state, 'a');
  assert.equal(result.blessing.player.id, 'c');
  assert.equal(result.blessing.points, 900);
  assert.equal(result.nemesis.player.id, 'e');
  assert.equal(result.nemesis.points, -900);
});

test('one shared game qualifies for blessing and nemesis', () => {
  const state = {
    players: ['a', 'b', 'c'].map((id) => ({ id, name: id })),
    sessions: [
      {
        id: 'win',
        status: 'settled',
        participants: [
          { id: 'a', points: 100, rounds: 1 },
          { id: 'b', points: -100, rounds: 1 },
        ],
      },
      {
        id: 'loss',
        status: 'settled',
        participants: [
          { id: 'a', points: -200, rounds: 1 },
          { id: 'c', points: 200, rounds: 1 },
        ],
      },
    ],
  };
  const result = playerTableCompanions(state, 'a');
  assert.equal(result.blessing.player.id, 'b');
  assert.equal(result.blessing.games, 1);
  assert.equal(result.nemesis.player.id, 'c');
  assert.equal(result.nemesis.games, 1);
});

test('current game streak weights grouped reports and follows the latest report rather than session total', () => {
  const sessions = [
    {
      id: '1',
      date: '01',
      status: 'settled',
      participants: [{ id: 'a', points: -100, rounds: 2 }],
    },
    {
      id: '2',
      date: '02',
      status: 'settled',
      participants: [
        {
          id: 'a',
          points: 500,
          rounds: 5,
          entries: [
            { start_game: 4, end_game: 5, points: -100 },
            { start_game: 1, end_game: 3, points: 600 },
          ],
        },
      ],
    },
  ];
  assert.equal(playerCurrentStreak({ sessions }, 'a'), 1);
  assert.equal(playerCurrentStreak({ sessions }, 'a', 'game'), -2);
  sessions.push({
    id: '3',
    date: '03',
    status: 'settled',
    participants: [{ id: 'a', points: -300, rounds: 3 }],
  });
  assert.equal(playerCurrentStreak({ sessions }, 'a', 'game'), -5);
});

test('profile history sorts all sessions by time or signed money amount without mutating input', () => {
  const session = (id, date, points, multiplier_units) => ({
    id,
    date,
    multiplier_units,
    participants: [{ id: 'a', points }],
  });
  const sessions = [
    session('first', '2026-12-01', 10000, 1000),
    session('second', '2026-12-02', 5000, 10000),
    session('loss', '2026-12-03', -10000, 10000),
  ];
  const ids = (order) => sortPlayerHistory(sessions, 'a', order).map((s) => s.id);
  assert.deepEqual(ids('newest'), ['loss', 'second', 'first']);
  assert.deepEqual(ids('oldest'), ['first', 'second', 'loss']);
  assert.deepEqual(ids('amount-high'), ['second', 'first', 'loss']);
  assert.deepEqual(ids('amount-low'), ['loss', 'first', 'second']);
  assert.equal(sessions[0].id, 'first');
});

test('full companion rankings include every shared player in deterministic category order', () => {
  const players = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({ id, name: id }));
  const session = (id, peer, points, rounds) => ({
    id,
    status: 'settled',
    participants: [
      { id: 'a', points, rounds },
      { id: peer, points: -points, rounds },
    ],
  });
  const state = {
    players,
    sessions: [
      session('1', 'b', 100, 1),
      session('2', 'c', 300, 2),
      session('3', 'd', -100, 1),
      session('4', 'e', -300, 2),
      session('5', 'f', 0, 1),
    ],
  };
  const before = structuredClone(state);
  const lists = playerTableCompanionRankings(state, 'a');
  assert.deepEqual(
    lists.frequent.map((r) => r.player.id),
    ['e', 'c', 'd', 'f', 'b'],
  );
  assert.deepEqual(
    lists.blessing.map((r) => r.player.id),
    ['c', 'b'],
  );
  assert.deepEqual(
    lists.nemesis.map((r) => r.player.id),
    ['e', 'd'],
  );
  for (const [key, records] of Object.entries(lists))
    assert.deepEqual(playerTableCompanions(state, 'a')[key], records[0]);
  assert.deepEqual(playerTableCompanionRankings(state, 'missing'), {
    frequent: [],
    blessing: [],
    nemesis: [],
  });
  assert.deepEqual(state, before);
});

test('reverse companion roles reflect other players top matches, using their own results', () => {
  const players = ['a', 'b', 'c', 'd'].map((id) => ({ id, name: id }));
  const session = (id, first, second, points, rounds) => ({
    id,
    status: 'settled',
    participants: [
      { id: first, points, rounds },
      { id: second, points: -points, rounds },
    ],
  });
  const state = {
    players,
    sessions: [
      session('1', 'a', 'b', 100, 2),
      session('2', 'a', 'c', -300, 3),
      session('3', 'b', 'd', -200, 1),
    ],
  };
  const before = structuredClone(state);
  const roles = playerCompanionRoles(state, 'a');
  assert.deepEqual(
    roles.frequent.map((r) => r.player.id),
    ['c', 'b'],
  );
  assert.deepEqual(
    roles.blessing.map((r) => r.player.id),
    ['c'],
  );
  assert.deepEqual(
    roles.nemesis.map((r) => r.player.id),
    [],
  );
  assert.equal(roles.blessing[0].points, 300);
  assert.deepEqual(playerCompanionRoles(state, 'missing'), {
    frequent: [],
    blessing: [],
    nemesis: [],
  });
  assert.deepEqual(state, before);
});

test('ranking ties use lifetime net results for both session and game streaks', () => {
  const rows = [
    {
      id: 'a',
      name: 'A',
      rounds: 10,
      points: 100,
      streaks: { win: 2, loss: 1 },
      gameStreaks: { win: 4, loss: 1 },
    },
    {
      id: 'b',
      name: 'B',
      rounds: 10,
      points: 300,
      streaks: { win: 2, loss: 1 },
      gameStreaks: { win: 4, loss: 1 },
    },
    {
      id: 'c',
      name: 'C',
      rounds: 10,
      points: -50,
      streaks: { win: 2, loss: 1 },
      gameStreaks: { win: 4, loss: 1 },
    },
  ];
  for (const direction of ['ascending', 'descending']) {
    assert.deepEqual(
      rows.toSorted(comparePlayers('rounds', direction)).map((r) => r.id),
      ['b', 'a', 'c'],
    );
    for (const metric of ['win-streak', 'game-win-streak'])
      assert.deepEqual(
        rows.toSorted(comparePlayers(metric, direction)).map((r) => r.id),
        ['b', 'a', 'c'],
      );
    assert.deepEqual(
      rows.toSorted(comparePlayers('loss-streak', direction)).map((r) => r.id),
      ['c', 'a', 'b'],
    );
  }
});

test('tied negative stats place greater lifetime winnings later in both sorting directions', () => {
  const rows = [
    {
      id: 'a',
      name: 'A',
      points: 500,
      streaks: { loss: 2 },
      gameStreaks: { loss: 4 },
      sessionRecords: { loss: { points: -100 } },
      gameRecords: { loss: { points: -200, rounds: 2 } },
    },
    {
      id: 'b',
      name: 'B',
      points: -500,
      streaks: { loss: 2 },
      gameStreaks: { loss: 4 },
      sessionRecords: { loss: { points: -100 } },
      gameRecords: { loss: { points: -100, rounds: 1 } },
    },
  ];
  for (const metric of ['max-loss', 'game-max-loss', 'loss-streak', 'game-loss-streak'])
    for (const direction of ['ascending', 'descending'])
      assert.deepEqual(
        rows.toSorted(comparePlayers(metric, direction)).map((p) => p.id),
        ['b', 'a'],
      );
});

test('equal win streaks rank Grace Y above Ivy above Eric by lifetime net winnings', () => {
  const rows = [
    { id: 'ivy', name: 'Ivy', points: -8800, streaks: { win: 5 }, gameStreaks: { win: 5 } },
    { id: 'grace', name: 'Grace Y', points: 3800, streaks: { win: 5 }, gameStreaks: { win: 5 } },
    { id: 'eric', name: 'Eric Hsu', points: -29100, streaks: { win: 5 }, gameStreaks: { win: 5 } },
  ];
  for (const metric of ['win-streak', 'game-win-streak'])
    for (const direction of ['ascending', 'descending'])
      assert.deepEqual(
        rows.toSorted(comparePlayers(metric, direction)).map((p) => p.id),
        ['grace', 'ivy', 'eric'],
      );
});

test('total winnings use competition ranks with gaps after tied totals', () => {
  const rows = Array.from({ length: 13 }, (_, index) => ({
    id: String(index),
    name: String(index),
    points: 1300 - index * 100,
    money: BigInt(1300 - index * 100),
  }));
  rows[11].points = rows[10].points;
  rows[11].money = rows[10].money;
  for (const metric of ['total', 'total-money']) {
    const sorted = rows.toSorted(comparePlayers(metric));
    assert.deepEqual(playerRankingPlaces(sorted, metric).slice(9), [10, 11, 11, 13]);
  }
  assert.deepEqual(
    playerRankingPlaces([{ points: 10 }, { points: 10 }, { points: 20 }], 'total'),
    [1, 1, 3],
  );
  assert.deepEqual(playerRankingPlaces([{ rounds: 10 }, { rounds: 10 }], 'rounds'), [1, 1]);
});

test('all ranking metrics share ranks for equal values while retaining display tie-break order', () => {
  const rows = [
    {
      id: 'a',
      name: 'A',
      points: 100,
      money: 1000n,
      rounds: 2,
      wins: 1,
      losses: 1,
      streaks: { win: 2, loss: 1 },
      gameStreaks: { win: 2, loss: 1 },
      sessionRecords: { win: { points: 100 }, loss: { points: -100 } },
      gameRecords: { win: { points: 100, rounds: 2 }, loss: { points: -100, rounds: 2 } },
    },
    {
      id: 'b',
      name: 'B',
      points: 200,
      money: 2000n,
      rounds: 4,
      wins: 2,
      losses: 2,
      streaks: { win: 2, loss: 1 },
      gameStreaks: { win: 2, loss: 1 },
      sessionRecords: { win: { points: 100 }, loss: { points: -100 } },
      gameRecords: { win: { points: 200, rounds: 4 }, loss: { points: -200, rounds: 4 } },
    },
  ];
  for (const metric of [
    'average',
    'average-money',
    'win-rate',
    'win-streak',
    'loss-streak',
    'game-win-streak',
    'game-loss-streak',
    'max-win',
    'max-loss',
    'game-max-win',
    'game-max-loss',
  ]) {
    for (const direction of ['ascending', 'descending']) {
      const sorted = rows.toSorted(comparePlayers(metric, direction));
      assert.deepEqual(playerRankingPlaces(sorted, metric), [1, 1], metric);
      assert.equal(sorted[0].id, metric.includes('loss') ? 'a' : 'b', metric);
    }
  }
  assert.deepEqual(
    playerRankingPlaces(
      [{ streaks: { win: 0 } }, { streaks: { win: 0 } }, { streaks: { win: 1 } }],
      'win-streak',
    ),
    [1, 1, 3],
  );
  assert.deepEqual(
    playerRankingPlaces(
      [
        { wins: 0, losses: 0 },
        { wins: 0, losses: 0 },
      ],
      'win-rate',
    ),
    [1, 1],
  );
});

test('companion ties prioritize shared games, then the tied players lifetime net results', () => {
  const players = ['a', 'b', 'c', 'd', 'e', 'z'].map((id) => ({ id, name: id }));
  const session = (id, first, second, points, rounds = 1) => ({
    id,
    status: 'settled',
    participants: [
      { id: first, points, rounds },
      { id: second, points: -points, rounds },
    ],
  });
  const state = {
    players,
    sessions: [
      session('b', 'a', 'b', 100),
      session('c', 'a', 'c', 100),
      session('d', 'a', 'd', -100),
      session('e', 'a', 'e', -100),
      session('extra-c', 'c', 'z', 500),
      session('extra-e', 'e', 'z', 500),
    ],
  };
  let rankings = playerTableCompanionRankings(state, 'a');
  assert.deepEqual(
    rankings.blessing.map((r) => r.player.id),
    ['b', 'c'],
  );
  assert.deepEqual(
    rankings.nemesis.map((r) => r.player.id),
    ['e', 'd'],
  );
  assert.deepEqual(
    rankings.frequent.map((r) => r.player.id),
    ['e', 'c', 'd', 'b'],
  );
  state.sessions[1].participants.forEach((p) => {
    p.rounds = 2;
  });
  rankings = playerTableCompanionRankings(state, 'a');
  assert.equal(rankings.blessing[0].player.id, 'c');
  assert.equal(rankings.frequent[0].player.id, 'c');
});

test('live reports update records, streaks, companions and reverse roles before settlement', () => {
  const player = { id: 'a', name: 'Alice' };
  const result = { id: 'a', points: null, rounds: null, entries: [] };
  const peer = { id: 'b', points: null, rounds: null, entries: [] };
  const live = {
    id: 'live',
    date: '2026-12-17',
    status: 'active',
    multiplier_units: 2500,
    participants: [result, peer],
  };
  const state = {
    players: [player, { id: 'b', name: 'Bob' }],
    sessions: [
      {
        id: 'past',
        date: '2026-12-16',
        status: 'settled',
        multiplier_units: 2500,
        participants: [{ id: 'a', points: 100, rounds: 1 }],
      },
      live,
    ],
  };
  assert.equal(playerCurrentStreak(state, 'a'), 1);
  assert.equal(playerSessionRecords(state, 'a').win.points, 100);
  Object.assign(result, {
    points: 400,
    rounds: 2,
    entries: [{ start_game: 1, end_game: 2, points: 400 }],
  });
  Object.assign(peer, {
    points: -400,
    rounds: 2,
    entries: [{ start_game: 1, end_game: 2, points: -400 }],
  });
  const snapshot = () => ({
    total: playerTotals(state, player).points,
    sessionStreak: playerCurrentStreak(state, 'a'),
    gameStreak: playerCurrentStreak(state, 'a', 'game'),
    longest: playerSessionStreaks(state, 'a').win,
    longestGames: playerGameStreaks(state, 'a').win,
    record: playerSessionRecords(state, 'a').win.points,
    gameRecord: playerGameRecords(state, 'a').win.points / playerGameRecords(state, 'a').win.rounds,
    companion: playerTableCompanions(state, 'a').blessing.player.id,
    reverse: playerCompanionRoles(state, 'a').nemesis.map((r) => r.player.id),
  });
  assert.deepEqual(snapshot(), {
    total: 500,
    sessionStreak: 2,
    gameStreak: 3,
    longest: 2,
    longestGames: 3,
    record: 400,
    gameRecord: 200,
    companion: 'b',
    reverse: ['b'],
  });
  const beforeSettlement = snapshot();
  live.status = 'settled';
  assert.deepEqual(snapshot(), beforeSettlement);
  live.status = 'active';
  result.points = -600;
  result.entries[0].points = -600;
  peer.points = 600;
  peer.entries[0].points = 600;
  assert.equal(playerTotals(state, player).points, -500);
  assert.equal(playerCurrentStreak(state, 'a'), -1);
  assert.equal(playerCurrentStreak(state, 'a', 'game'), -2);
  assert.equal(playerSessionRecords(state, 'a').loss.points, -600);
  assert.equal(
    playerGameRecords(state, 'a').loss.points / playerGameRecords(state, 'a').loss.rounds,
    -300,
  );
  assert.equal(playerTableCompanions(state, 'a').nemesis.player.id, 'b');
  Object.assign(result, { points: null, rounds: null, entries: [] });
  assert.equal(playerCurrentStreak(state, 'a'), 1);
  assert.equal(playerSessionRecords(state, 'a').loss, null);
  assert.equal(playerTableCompanions(state, 'a').frequent, null);
});
