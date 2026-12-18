import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/server.js';
import { renderSession } from '../public/session-ui.js';
import { playerAvatars } from '../public/ui.js';

test('session API and overview follow joining order rather than account age or current identity', async (t) => {
  const { server, db } = createApp({
    dbPath: ':memory:',
    password: 'participant-order-password',
    secure: false,
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    server.close();
    db.close();
  });
  db.prepare('INSERT INTO players(id,name,created_at) VALUES (?,?,?)').run(
    'older',
    'Older',
    '2020-01-01',
  );
  db.prepare('INSERT INTO players(id,name,created_at) VALUES (?,?,?)').run(
    'newer',
    'Newer',
    '2021-01-01',
  );
  for (const id of ['one', 'two'])
    db.prepare('INSERT INTO sessions(id,date,total_rounds,finalized) VALUES (?, ?, 1, 1)').run(
      id,
      '2000-01-01',
    );
  const join = db.prepare('INSERT INTO participation(session_id,player_id) VALUES (?,?)');
  join.run('one', 'newer');
  join.run('two', 'older');
  join.run('one', 'older');
  join.run('two', 'newer');
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/state`);
  assert.equal(response.status, 200);
  const state = await response.json();
  const first = state.sessions.find((s) => s.id === 'one');
  assert.deepEqual(
    first.participants.map((p) => p.id),
    ['newer', 'older'],
  );
  assert.deepEqual(
    state.sessions.find((s) => s.id === 'two').participants.map((p) => p.id),
    ['older', 'newer'],
  );
  for (const playerId of ['newer', 'older']) {
    const html = renderSession(first, { ...state, playerId }, { amount: String, view: 'overview' });
    const overview = html.slice(html.indexOf('id="session-panel-overview"'));
    assert.ok(overview.indexOf('/players/newer') < overview.indexOf('/players/older'));
  }
});

test('avatar previews keep join order and replace the sixth slot when the current user is outside it', () => {
  const players = Array.from({ length: 8 }, (_, index) => ({
    id: String(index),
    name: `Player ${index}`,
  }));
  const html = playerAvatars(players, '7');
  for (let i = 0; i < 5; i++) assert.match(html, new RegExp(`aria-label="Player ${i}"`));
  assert.doesNotMatch(html, /Player 5|Player 6/);
  assert.match(html, /Player 7 · 你已參與此牌局/);
  const unchanged = playerAvatars(players, '2');
  assert.ok(unchanged.indexOf('Player 1') < unchanged.indexOf('Player 2'));
  assert.ok(unchanged.indexOf('Player 2') < unchanged.indexOf('Player 3'));
  assert.match(html, /其他 2 位玩家/);
});
