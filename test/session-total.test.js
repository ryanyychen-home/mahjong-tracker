import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/server.js';
import { sessionSettingsForm, renderSession } from '../public/session-ui.js';

test('settlement requires a valid total but no separate confirmation, including existing unconfirmed sessions', async (t) => {
  const password = 'session-total-test-password';
  const { server, db } = createApp({ dbPath: ':memory:', password, secure: false });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    server.close();
    db.close();
  });
  let cookie = '';
  const call = async (path, body, expected = 200) => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { cookie, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (response.headers.has('set-cookie'))
      cookie = response.headers.get('set-cookie').split(';')[0];
    const data = await response.json();
    assert.equal(response.status, expected, JSON.stringify(data));
    return data;
  };
  await call('admin/login', { password });
  await call('sessions', { date: '2000-01-01', title: 'No checkbox' });
  const session = async () => (await call('state')).sessions[0];
  const path = `sessions/${(await session()).id}`;
  assert.equal((await session()).recording_mode, 'ranges');
  await call(
    'sessions',
    { date: '2000-01-01', title: 'Retired mode', recordingMode: 'total' },
    400,
  );
  for (const [i, points] of ['14', '0', '0', '-14'].entries()) {
    await call('players', { name: `Player ${i}` });
    await call(path + '/join', {});
    await call(path + '/result', { startGame: 1, endGame: 1, points, version: 0 });
  }
  assert.match((await call(path + '/settle', { version: 0 }, 400)).error, /填寫總將數/);
  await call(path + '/settings', { totalRounds: 0, version: 0 }, 400);
  await call(path + '/settings', { totalRounds: 1, version: 0 });
  assert.equal((await session()).finalized, 0); // Existing legacy flag no longer gates settlement.
  assert.doesNotMatch(sessionSettingsForm(await session()), /finalized|確認最終總將數/);
  assert.doesNotMatch(
    renderSession(await session(), { admin: true }, { amount: String }),
    /待管理員確認|總將數已確認/,
  );
  await call(path + '/settle', { version: 1 });
  assert.equal((await session()).status, 'settled');
});
