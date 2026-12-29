import { JSDOM } from 'jsdom';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  sessionAdminControls,
  sessionAdminPlayerPicker,
  sessionAdminPlayerChoices,
  sessionScoreTools,
} from '../public/session-games.js';
import {
  renderSession,
  sessionSettingsPanel,
  sessionStatus,
  sessionHeading,
  sessionHistory,
} from '../public/session-ui.js';
import { playerPickerChoices } from '../public/player-search.js';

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

test('one edit button opens settings and deletion while the status badge handles settlement', () => {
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
  assert.doesNotMatch(html, /session-admin-controls|data-action="delete"/);
  assert.match(header, /<button[^>]+session-status-action[^>]+data-action="settle"/);
  assert.equal((header.match(/data-action="settings"/g) || []).length, 1);
  assert.doesNotMatch(header, /data-action="rename"|data-action="date"/);
  const settings = sessionSettingsPanel(session, state);
  assert.match(settings, /name="title"/);
  assert.match(settings, /name="date"/);
  assert.match(settings, /name="startTime"/);
  assert.doesNotMatch(settings, /data-action="settle"|data-action="reopen"/);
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
  assert.match(remove, /session-remove-player-picker/);
  assert.doesNotMatch(edit, /session-remove-player-picker/);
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
  assert.doesNotMatch(settledSettings, /data-action="reopen"/);
  assert.match(
    renderSession(settled, state, { amount: String }),
    /session-status-action[^>]+data-action="reopen"/,
  );
  assert.doesNotMatch(settledSettings, /name="total"|name="multiplier"/);
  assert.match(renderSession(settled, state, { amount: String }), /data-action="settings"/);
  assert.match(sessionScoreTools(future, state), /pick-remove-player/);
  assert.doesNotMatch(sessionScoreTools(future, state), /pick-edit-result|pick-delete-result/);
  assert.equal(sessionScoreTools(session, { ...state, admin: false }), '');
  assert.doesNotMatch(sessionAdminControls(settled, state), /data-action="reopen"/);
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
  assert.match(page, /連勝紀錄 \(場\/將\)/);
  assert.match(page, /連勝|勝/);
});

test('admin add-player search shares account-picker rows, filters participants, and offers valid new names', () => {
  const picker = new JSDOM(sessionAdminPlayerPicker(session, state, 'add-player')).window.document;
  assert.ok(picker.querySelector('input[type="search"]'));
  assert.ok(picker.querySelector('button[aria-label="搜尋玩家"]'));
  const results = (query) =>
    new JSDOM(sessionAdminPlayerChoices(session, state, query)).window.document;
  const carol = state.players.find((player) => player.id === 'c');
  const found = results('Carol');
  assert.equal(
    found.querySelector('[data-player="c"]').innerHTML,
    new JSDOM(playerPickerChoices([carol])).window.document.querySelector('[data-select="c"]')
      .innerHTML,
  );
  assert.equal(found.querySelector('[data-action="create-session-player"]'), null);
  assert.equal(found.querySelector('small').textContent, '尚未填寫 Zelle');
  const joined = results('Bob');
  assert.equal(joined.querySelector('[data-player="b"]'), null);
  assert.equal(joined.querySelector('[data-action="create-session-player"]'), null);
  assert.match(joined.body.textContent, /已在牌局中/);
  const fresh = results('New <X>');
  assert.equal(
    fresh.querySelector('[data-action="create-session-player"]').dataset.name,
    'New <X>',
  );
  assert.equal(fresh.querySelector('x'), null);
  assert.match(fresh.body.textContent, /建立「New <X>」並加入/);
  assert.equal(
    results('x'.repeat(13)).querySelector('[data-action="create-session-player"]'),
    null,
  );
  assert.equal(results('').querySelector('[data-action="create-session-player"]'), null);
  assert.equal(sessionAdminPlayerChoices(session, { ...state, admin: false }, 'New'), '');
  assert.equal(sessionAdminPlayerChoices({ ...session, status: 'settled' }, state, 'New'), '');
});

test('status badges are actionable only for admins on an active or settled session', () => {
  assert.doesNotMatch(sessionStatus(session), /<button|data-action/);
  assert.doesNotMatch(
    renderSession(session, { ...state, admin: false }, { amount: String }),
    /data-action="settle"|data-action="reopen"/,
  );
  const future = { ...session, date: '2099-01-01' };
  assert.doesNotMatch(sessionStatus(future, { admin: true }), /<button|data-action/);
  assert.doesNotMatch(renderSession(future, state, { amount: String }), /data-action="settle"/);
  const status = sessionStatus(session, { admin: true });
  assert.match(status, /type="button"/);
  assert.match(status, /aria-haspopup="dialog"/);
  assert.match(status, /aria-label="進行中，結算牌局"/);
});

test('homepage badges expose the same admin actions without nesting controls in session links', () => {
  const active = sessionHeading(session, { admin: true });
  assert.match(active, /data-action="settle"/);
  assert.doesNotMatch(sessionHeading(session), /data-action="settle"/);
  assert.doesNotMatch(
    sessionHeading({ ...session, date: '2099-01-01' }, { admin: true }),
    /data-action="settle"/,
  );
  const settled = { ...session, status: 'settled', title: '<Weekend>' };
  for (const admin of [true, false]) {
    const html = sessionHistory([settled], { ...state, admin }, { amount: String });
    const doc = new JSDOM(html).window.document;
    const link = doc.querySelector('a.history-card-link');
    assert.equal(link.getAttribute('href'), '/sessions/s');
    assert.equal(link.textContent.trim(), '<Weekend>');
    assert.equal(doc.querySelector('a button'), null);
    assert.equal(doc.querySelector('a a'), null);
    assert.equal(doc.querySelectorAll('button[data-action="reopen"]').length, admin ? 1 : 0);
    assert.equal(doc.querySelector('.history-card').tagName, 'ARTICLE');
  }
});
