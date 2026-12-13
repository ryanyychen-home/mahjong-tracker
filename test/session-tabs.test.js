import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderSession, mySessionResults } from '../public/session-ui.js';
import { selectSessionView } from '../public/session-tabs.js';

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
      id: 'me',
      name: 'Alice',
      points: 100,
      rounds: 1,
      entries: [{ id: 'a', start_game: 1, end_game: 1, points: 100, note: 'Hello' }],
    },
  ],
};

test('My Results is inline and the add button and expandable editor precede saved scores', () => {
  const state = { playerId: 'me', admin: false };
  const html = renderSession(session, state, { amount: String });
  assert.match(html, /class="ranking-tabs session-views"/);
  assert.match(html, /data-session-view="mine" aria-selected="true"/);
  assert.match(html, /data-session-panel="overview"\s+hidden/);
  const mine = mySessionResults(session, state, { amount: String });
  assert.ok(mine.indexOf('my-session-totals') < mine.indexOf('新增成績'));
  assert.ok(mine.indexOf('新增成績') < mine.indexOf('my-score-editor'));
  assert.ok(mine.indexOf('my-score-editor') < mine.indexOf('range-ledger-entry'));
  assert.match(mine, /id="my-score-editor"[^>]*hidden/);
  assert.doesNotMatch(mine, /<dialog|要更正已填寫|可一次填寫一將/);
  const overview = renderSession(session, state, { amount: String, view: 'overview' });
  assert.match(overview, /data-session-panel="mine"\s+hidden/);
  assert.match(overview, /data-session-view="overview" aria-selected="true"/);
});

test('My Results opens the first score form for an active player with no reports', () => {
  const empty = {
    ...session,
    participants: [{ ...session.participants[0], points: null, rounds: null, entries: [] }],
  };
  const state = { playerId: 'me' };
  const html = mySessionResults(empty, state, { amount: String });
  assert.match(html, /id="my-score-editor"[^>]*>\s*<div class="inline-score-heading">/);
  assert.match(html, /data-result-form="s"/);
  assert.match(html, /data-selected="\[\]"/);
  assert.doesNotMatch(html, /data-action="range-edit"|data-cancel-score/);
  assert.doesNotMatch(
    mySessionResults({ ...empty, status: 'settled' }, state, { amount: String }),
    /data-result-form/,
  );
});

test('unjoined, future, anonymous and settled players get appropriate states without editable settled reports', () => {
  assert.match(mySessionResults(session, {}, { amount: String }), /選擇玩家/);
  assert.match(mySessionResults(session, { playerId: 'other' }, { amount: String }), /加入牌局/);
  assert.match(
    mySessionResults({ ...session, date: '2099-01-01' }, { playerId: 'me' }, { amount: String }),
    /開始後/,
  );
  const html = mySessionResults(
    { ...session, status: 'settled' },
    { playerId: 'me' },
    { amount: String },
  );
  assert.match(html, /Hello/);
  assert.doesNotMatch(html, /data-action="range-edit"|data-action="delete-range-result"|<form/);
});

test('tab changes preserve existing panel contents and unfinished inputs', () => {
  const tabs = ['mine', 'overview', 'games'].map((view) => ({
    dataset: { sessionView: view },
    attributes: {},
    tabIndex: 0,
    setAttribute(name, value) {
      this.attributes[name] = value;
    },
    focus() {
      this.focused = true;
    },
  }));
  const draft = { value: 'unsaved note' };
  const panels = ['mine', 'overview', 'games'].map((view) => ({
    dataset: { sessionPanel: view },
    hidden: false,
    draft,
  }));
  const root = {
    querySelectorAll: (selector) => (selector === '[data-session-view]' ? tabs : panels),
  };
  assert.equal(selectSessionView(root, 'overview', true), true);
  assert.equal(panels[0].hidden, true);
  assert.equal(tabs[1].focused, true);
  assert.equal(selectSessionView(root, 'games', true), true);
  assert.equal(panels[2].hidden, false);
  assert.equal(panels[1].hidden, true);
  assert.equal(tabs[2].focused, true);
  selectSessionView(root, 'mine');
  assert.equal(panels[0].draft, draft);
  assert.equal(panels[0].draft.value, 'unsaved note');
  assert.equal(tabs[0].tabIndex, 0);
  assert.equal(selectSessionView(root, 'invalid'), false);
});
