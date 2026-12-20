import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sessionChatShell } from '../public/session-chat.js';
import { renderSession, resultFields } from '../public/session-ui.js';

test('session chat displays one saved 心得 per player with no separate composer or editing controls', () => {
  const session = {
    id: 's',
    date: '2000-01-01',
    status: 'active',
    participants: [
      { id: 'me', name: 'Alice', points: 0, note: '持平也值得紀念 🀄' },
      { id: 'friend', name: 'Bob', points: 100, note: '這一局\n<script>不會執行</script>' },
      { id: 'missing', name: 'Charlie', points: null, note: '未提交的心得' },
      { id: 'empty', name: 'Dora', points: -100, note: '' },
    ],
  };
  const html = sessionChatShell(session, { playerId: 'me' });
  assert.equal((html.match(/<article/g) || []).length, 2);
  assert.match(html, /chat-message-own/);
  assert.doesNotMatch(html, /chat-heading|chat-eyebrow|chat-status|<h2>|TABLE TALK|這一局的名場面/);
  assert.match(html, /持平也值得紀念/);
  assert.match(html, /&lt;script&gt;/);
  assert.doesNotMatch(html, /<script|<input|<textarea|<form|<button|未提交的心得/);
  assert.match(html, /href="\/players\/friend"/);
  const fields = resultFields(session, session.participants[0]);
  assert.match(fields, /name="note"/);
  assert.match(fields, /持平也值得紀念/);
  session.participants[0].note = '更新後取代原本那一句';
  const updated = sessionChatShell(session, { playerId: 'me' });
  assert.match(updated, /更新後取代原本那一句/);
  assert.doesNotMatch(updated, /持平也值得紀念/);
});

test('settled notes are display-only and empty sessions show an appropriate state', () => {
  const session = {
    id: 's',
    date: '2000-01-01',
    status: 'settled',
    base_units: 300,
    tai_units: 100,
    multiplier_units: 2500,
    participants: [],
  };
  assert.match(sessionChatShell(session, { playerId: null }), /這場還沒有留下心得/);
  session.status = 'active';
  assert.match(sessionChatShell(session, { playerId: null }), /填寫成績時/);
  session.status = 'settled';
  session.participants = [{ id: 'me', name: 'Alice', points: 0, rounds: 1, note: '今晚很開心' }];
  const html = renderSession(session, { playerId: 'me', admin: false }, { amount: String });
  assert.match(html, /今晚很開心/);
  assert.doesNotMatch(html, /data-result-form|data-action="edit-result"|chat-compose/);
});

test('chat groups notes by the last reported game, then session join order, including combined reports', () => {
  const entry = (start, end, note) => ({ start_game: start, end_game: end, points: 0, note });
  const session = {
    status: 'active',
    recording_mode: 'ranges',
    participants: [
      {
        id: 'a',
        name: 'Alice',
        join_order: 8,
        points: 0,
        entries: [
          entry(3, 4, 'Combined late'),
          entry(1, 1, 'First late'),
          entry(2, 2, 'Second late'),
        ],
      },
      {
        id: 'z',
        name: 'Zoe',
        join_order: 2,
        points: 0,
        entries: [
          entry(2, 2, 'Second early'),
          entry(1, 1, 'First early'),
          entry(4, 4, 'Combined early'),
        ],
      },
    ],
  };
  const html = sessionChatShell(session, { playerId: 'a' });
  const expected = [
    '第 1 將',
    'First early',
    'First late',
    '第 2 將',
    'Second early',
    'Second late',
    '第 4 將',
    'Combined early',
    'Combined late',
  ];
  for (let i = 1; i < expected.length; i++)
    assert.ok(html.indexOf(expected[i - 1]) < html.indexOf(expected[i]), expected[i]);
  assert.equal((html.match(/class="chat-game-group"/g) || []).length, 3);
  assert.equal((html.match(/Combined early/g) || []).length, 1);
  assert.doesNotMatch(html, /第 3–4 將/);
  const legacy = sessionChatShell(
    {
      status: 'settled',
      participants: [
        { id: 'z', name: 'Zoe', join_order: 1, points: 0, note: 'Legacy early' },
        { id: 'a', name: 'Alice', join_order: 2, points: 0, note: 'Legacy late' },
      ],
    },
    { playerId: null },
  );
  assert.match(legacy, /整場心得/);
  assert.ok(legacy.indexOf('Legacy early') < legacy.indexOf('Legacy late'));
  assert.doesNotMatch(legacy, /第 1 將/);
});
