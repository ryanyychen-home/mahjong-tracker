import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  sessionAdminControls,
  sessionAdminPlayerPicker,
  sessionScoreTools,
} from '../public/session-admin.js';
import { renderSession, sessionSettingsPanel } from '../public/session-ui.js';

const session = {
  id: 's',
  date: '2000-01-01',
  status: 'active',
  recording_mode: 'ranges',
  total_rounds: 4,
  multiplier_units: 2500,
  base_units: 300,
  tai_units: 100,
  participants: [
    {
      id: 'a',
      name: '<Alice>',
      title: '雀神',
      title_color: 'sky',
      points: 100,
      rounds: 1,
      entries: [],
    },
    { id: 'b', name: 'Bob', points: null, rounds: null, entries: [] },
  ],
};
const state = {
  admin: true,
  playerId: 'a',
  sessions: [session],
  players: [
    ...session.participants,
    { id: 'c', name: '<Carol>', title: '雀神', title_color: 'sky' },
  ],
};

test('one session edit button opens settings and lifecycle actions while score icons stay above the table', () => {
  const html = renderSession(session, state, { amount: String });
  const overview = html
    .split('id="session-panel-overview"')[1]
    .split('id="session-panel-games"')[0];
  assert.doesNotMatch(
    overview,
    /participant-result|session-game-summary|pick-edit-result|pick-delete-result/,
  );
  assert.match(overview, /牌桌聊天室/);
  assert.doesNotMatch(overview, /session-admin-controls|data-action="settle"|data-action="delete"/);
  assert.doesNotMatch(overview, /data-action="add-player"/);
  assert.doesNotMatch(sessionAdminControls(session, state), /data-action="add-player"/);
  const header = html.split('class="ranking-tabs session-views"')[0];
  assert.match(header, /<strong>4<\/strong>\s*<button[^>]+class="session-add-game"/);
  assert.match(header, /data-action="settings"/);
  const games = html.split('id="session-panel-games"')[1];
  assert.match(games, /data-action="add-player"/);
  assert.match(games, /<table/);
  assert.doesNotMatch(games, /位玩家 · 單位/);
  assert.doesNotMatch(html, /session-admin-controls|data-action="settle"|data-action="delete"/);
  assert.equal((header.match(/data-action="settings"/g) || []).length, 1);
  assert.doesNotMatch(header, /data-action="rename"|data-action="date"/);
  const settings = sessionSettingsPanel(session, state);
  assert.match(settings, /name="title"/);
  assert.match(settings, /name="date"/);
  assert.match(settings, /name="startTime"/);
  assert.match(settings, /data-action="settle"/);
  assert.doesNotMatch(settings, /管理員控制/);
  assert.match(settings, /data-action="delete"/);
  assert.equal(sessionSettingsPanel(session, { ...state, admin: false }), '');
  assert.ok(games.indexOf('session-score-tools') < games.indexOf('<table'));
  assert.match(games, /aria-label="編輯成績"/);
  assert.doesNotMatch(games, /aria-label="刪除成績"|pick-delete-result/);
  assert.match(games, /aria-label="移除玩家"/);
  const tools = sessionScoreTools(session, state);
  assert.equal((tools.match(/<button/g) || []).length, 3);
  assert.ok(
    tools.indexOf('data-action="add-player"') < tools.indexOf('data-action="pick-remove-player"'),
  );
  assert.match(tools, /class="session-score-action" data-action="add-player"/);
  assert.match(tools, /class="session-score-action danger-text" data-action="pick-remove-player"/);
  assert.doesNotMatch(tools, />編輯成績<|>刪除成績</);
  assert.match(games, /<td>1<\/td>/);
  assert.match(games, /\+\$0\.25/);
  const rows = games.split('<tbody>')[1].split('</tbody>')[0];
  assert.doesNotMatch(rows, /data-action=/);
  assert.doesNotMatch(sessionAdminControls(session, { ...state, admin: false }), /button/);
});

test('player pickers filter eligible players and escape names while retaining custom tags', () => {
  const add = sessionAdminPlayerPicker(session, state, 'add-player');
  assert.match(add, /data-player="c"/);
  assert.match(add, /&lt;Carol&gt;/);
  assert.doesNotMatch(add, /data-player="a"|data-player="b"|<Carol>/);
  assert.match(
    sessionAdminPlayerPicker(session, { ...state, players: session.participants }, 'add-player'),
    /沒有可選擇的玩家/,
  );
  assert.match(
    sessionScoreTools({ ...session, participants: [] }, state),
    /data-action="add-player"/,
  );
  const edit = sessionAdminPlayerPicker(session, state, 'edit-result');
  assert.match(edit, /&lt;Alice&gt;/);
  assert.match(edit, /data-title-color="sky"/);
  assert.doesNotMatch(edit, /data-player="c"|<Alice>/);
  assert.match(edit, /data-player="a"/);
  assert.match(edit, /data-player="b"/);
  const remove = sessionAdminPlayerPicker(session, state, 'remove-player');
  assert.match(remove, /data-player="a"/);
  assert.match(remove, /data-player="b"/);
  assert.equal(sessionAdminPlayerPicker(session, state, 'delete-result'), '');
});

test('future, settled, empty and unauthorized sessions only expose appropriate admin actions', () => {
  const future = { ...session, date: '2099-01-01' };
  assert.doesNotMatch(
    sessionAdminControls(future, state),
    /pick-edit-result|pick-delete-result|data-action="settle"/,
  );
  assert.match(sessionAdminControls(future, state), /刪除未來牌局/);
  assert.match(
    renderSession(future, state, { amount: String }).split('id="session-panel-games"')[1],
    /data-action="add-player"/,
  );
  assert.equal(sessionAdminPlayerPicker(future, state, 'edit-result'), '');
  const settled = { ...session, status: 'settled' };
  assert.equal(sessionScoreTools(settled, state), '');
  const settledSettings = sessionSettingsPanel(settled, state);
  assert.match(settledSettings, /data-action="reopen"/);
  assert.doesNotMatch(settledSettings, /name="total"|name="multiplier"/);
  assert.match(renderSession(settled, state, { amount: String }), /data-action="settings"/);
  assert.match(sessionScoreTools(future, state), /pick-remove-player/);
  assert.doesNotMatch(sessionScoreTools(future, state), /pick-edit-result|pick-delete-result/);
  assert.equal(sessionScoreTools(session, { ...state, admin: false }), '');
  assert.match(sessionAdminControls(settled, state), /data-action="reopen"/);
  assert.doesNotMatch(
    sessionAdminControls(settled, state),
    /pick-edit-result|pick-remove-player|data-action="settings"/,
  );
  assert.equal(sessionAdminPlayerPicker(settled, state, 'remove-player'), '');
  assert.equal(sessionAdminPlayerPicker(session, { ...state, admin: false }, 'edit-result'), '');
  assert.equal(sessionAdminPlayerPicker(session, state, 'invalid'), '');
  assert.match(
    sessionAdminPlayerPicker({ ...session, participants: [] }, state, 'edit-result'),
    /沒有可選擇的玩家/,
  );
  const page = renderSession(future, state, { amount: String });
  assert.match(page, /累積戰績/);
  assert.match(page, /連勝|勝/);
});
