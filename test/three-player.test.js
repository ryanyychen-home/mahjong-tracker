import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/server.js';

test('three-player session settles only after admin acknowledgment of participation warning', async (t) => {
  const password = 'three-player-test-password';
  const { server, db } = createApp({ dbPath: ':memory:', password, secure: false });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    server.close();
    db.close();
  });
  const base = `http://127.0.0.1:${server.address().port}/api/`;
  function client() {
    let cookie = '';
    return async (path, body, status = 200) => {
      const response = await fetch(base + path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { cookie, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (response.headers.has('set-cookie')) {
        cookie = response.headers.get('set-cookie').split(';')[0];
      }
      const result = await response.json();
      assert.equal(response.status, status, JSON.stringify(result));
      return result;
    };
  }
  const admin = client();
  await admin('admin/login', { password });
  await admin('sessions', { date: '2026-10-22', title: '三人牌局', totalRounds: 1 });
  const session = (await admin('state')).sessions[0];
  const path = `sessions/${session.id}`;
  const points = ['71', '-26', '-45'];
  const players = [];
  for (let i = 0; i < 3; i++) {
    const player = client();
    await player('players', { name: `三人玩家 ${i + 1}`, zelle: '' });
    await player(path + '/join', {});
    await player(path + '/result', { points: points[i], startGame: 1, endGame: 1, version: 0 });
    players.push(player);
  }
  await admin(path + '/settings', { totalRounds: 1, finalized: true, version: 0 });
  await admin(path + '/settle', { version: 1 }, 400);
  assert.equal((await admin('state')).sessions[0].status, 'active');
  await players[0](path + '/settle', { version: 1, acknowledgeWarning: true }, 403);
  await admin(path + '/settle', { version: 1, acknowledgeWarning: true });
  const settled = (await admin('state')).sessions[0];
  assert.equal(settled.status, 'settled');
  assert.equal(
    settled.participants.reduce((sum, player) => sum + player.rounds, 0),
    3,
  );
  assert.equal(
    settled.participants.reduce((sum, player) => sum + player.points, 0),
    0,
  );
});
