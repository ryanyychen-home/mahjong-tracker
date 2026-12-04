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
