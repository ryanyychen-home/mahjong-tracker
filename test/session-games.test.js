import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  sessionGameCells,
  sessionGameWindow,
  sessionGamesOverview,
} from '../public/session-games.js';
import { renderSession } from '../public/session-ui.js';

const amount = (points) => `score:${points}`;
const session = {
  id: 's',
  date: '2000-01-01',
  status: 'active',
  recording_mode: 'ranges',
  total_rounds: 4,
  base_units: 300,
  tai_units: 100,
  multiplier_units: 2500,
  participants: [
    {
      id: 'a',
      name: '<Alice>',
      title: '雀神',
      title_color: 'sky',
      points: 300,
      rounds: 3,
      entries: [
        { start_game: 1, end_game: 1, points: 0 },
        { start_game: 3, end_game: 4, points: 300 },
      ],
    },
    { id: 'b', name: 'Bob', points: null, rounds: null, entries: [] },
  ],
};

test('game cells preserve zero, gaps and combined reports without inventing individual scores', () => {
  const cells = sessionGameCells(session.participants[0], sessionGameWindow(session), { amount });
  assert.match(cells, /data-game-start="1" colspan="1"[^>]*>\s*score:0/);
  assert.match(cells, /data-game-start="2"[^>]*><\/td>/);
  assert.match(cells, /data-game-start="3" colspan="2"/);
  assert.match(cells, /第 3–4 將 合計/);
  assert.equal((cells.match(/score:300/g) || []).length, 1);
  assert.doesNotMatch(cells, /score:150/);
});

test('sessions start with one compact summary table and an accessible inline expansion control', () => {
  const html = sessionGamesOverview(session, {}, { amount });
  assert.match(html, /class="session-summary-table session-score-table"/);
  assert.equal((html.match(/<table/g) || []).length, 1);
  assert.match(html, /data-expanded="false"/);
  assert.match(html, /逐將<\/button>/);
  assert.match(html, /aria-controls="session-scores-s"/);
  assert.match(html, /id="session-scores-s"/);
  assert.match(html, /<td>score:300<\/td>\s*<td>3<\/td>/);
  assert.match(html, /\+\$0\.75/);
  assert.match(html, /尚未填寫/);
  assert.match(html, /data-title-color="sky"/);
  assert.doesNotMatch(html, /session-game-navigation|<dialog|<Alice>/);
  const expanded = sessionGamesOverview(session, {}, { amount, expanded: true });
  assert.match(expanded, /data-expanded="true"/);
  assert.match(expanded, /整場<\/button>/);
  assert.match(expanded, /rail-money/);
  assert.match(expanded, /data-game-start/);
  assert.match(expanded, /session-score-rail/);
  assert.equal((expanded.match(/<table/g) || []).length, 1);
  const restored = renderSession(session, {}, { amount, scoresExpanded: true });
  assert.match(restored, /data-expanded="true"/);
  assert.match(restored, /data-game-start/);
});

test('breakdown uses players as rows and games as columns without currency or a total column', () => {
  const html = sessionGamesOverview(session, { playerId: 'b' }, { amount, expanded: true });
  assert.equal((html.match(/scope="row"/g) || []).length, 2);
  assert.match(html, /sm:inline">第 <\/span>4/);
  assert.ok(html.indexOf('/players/a') < html.indexOf('/players/b'));
  assert.match(html, /data-title-color="sky"/);
  assert.equal((html.match(/class="avatar player-link-avatar"/g) || []).length, 2);
  assert.equal((html.match(/class="session-summary-identity"/g) || []).length, 2);
  assert.doesNotMatch(html, /session-game-total|整場總計/);
  assert.equal((html.match(/score:300/g) || []).length, 2);
  assert.doesNotMatch(html, /session-game-total/);
  assert.doesNotMatch(html, /<Alice>/);
  assert.match(html, /class="session-game-self"/);
  const page = renderSession(session, { playerId: 'a' }, { amount, view: 'games' });
  assert.match(page, /data-session-view="games" aria-selected="true"/);
  assert.match(page, /data-session-panel="games"\s*>/);
  assert.match(page, /data-session-panel="mine"\s+hidden/);
  assert.doesNotMatch(page, /data-game-strip-player|game-result-tag|player-game-tags/);
});

test('long sessions render bounded pages and clip combined cells without changing recorded totals', () => {
  const large = { ...session, total_rounds: 1000000 };
  assert.deepEqual(sessionGameWindow(large, -1), { page: 0, pages: 83334, start: 1, end: 12 });
  assert.deepEqual(sessionGameWindow(large, 999999), {
    page: 83333,
    pages: 83334,
    start: 999997,
    end: 1000000,
  });
  assert.equal(sessionGameWindow(large, NaN).page, 0);
  const player = {
    ...session.participants[0],
    entries: [{ start_game: 10, end_game: 14, points: 500 }],
  };
  const html = sessionGameCells(player, sessionGameWindow(large, 1), { amount });
  assert.match(html, /data-game-start="13" colspan="2"/);
  assert.match(html, /第 10–14 將 合計/);
  assert.equal((html.match(/score:500/g) || []).length, 1);
  const matrix = sessionGamesOverview(large, {}, { amount, page: 83333, expanded: true });
  assert.match(matrix, /sm:inline">第 <\/span>1000000/);
  assert.doesNotMatch(matrix, /第 999996 將/);
  assert.ok(matrix.length < 15000);
});

test('legacy and empty sessions explain the available data without generating per-game scores', () => {
  const html = sessionGamesOverview({ ...session, recording_mode: 'total' }, {}, { amount });
  assert.match(html, /整場總計/);
  assert.doesNotMatch(html, /scope="col">第 1 將/);
  assert.match(html, /class="session-summary-table"/);
  assert.match(html, /score:300/);
  assert.doesNotMatch(html, /data-session-scores-toggle/);
  assert.match(
    sessionGamesOverview({ ...session, participants: [] }, {}, { amount }),
    /尚無玩家加入/,
  );
});
