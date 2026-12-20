import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/server.js';
import { sessionSettingsForm, renderSession } from '../public/session-ui.js';

test('new sessions default to one game and require a positive integer game count', async (t) => {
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
  assert.equal((await session()).total_rounds, 1);
  for (const totalRounds of [null, 0, -1, 1.5, '2']) {
    await call('sessions', { date: '2000-01-01', title: 'Invalid count', totalRounds }, 400);
    await call(path + '/settings', { totalRounds, version: 0 }, 400);
  }
  await call(path + '/settings', { totalRounds: 2, version: 0 });
  assert.equal((await session()).total_rounds, 2);
  await call(path + '/settings', { totalRounds: 1, version: 1 });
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
  assert.equal((await session()).finalized, 0); // Existing legacy flag no longer gates settlement.
  assert.doesNotMatch(sessionSettingsForm(await session()), /finalized|確認最終總將數/);
  assert.doesNotMatch(
    renderSession(await session(), { admin: true }, { amount: String }),
    /待管理員確認|總將數已確認/,
  );
  await call(path + '/settle', { version: 2 });
  assert.equal((await session()).status, 'settled');
});

test('settlement confirms and atomically trims only trailing unreported games, preserving explicit zeros', async (t) => {
  const { server, db } = createApp({
    dbPath: ':memory:',
    password: 'trim-session-password',
    secure: false,
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => {
    server.close();
    db.close();
  });
  let cookie = '';
  const call = async (path, body, status = 200) => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { cookie, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    cookie = response.headers.get('set-cookie')?.split(';')[0] || cookie;
    const data = await response.json();
    assert.equal(response.status, status, JSON.stringify(data));
    return data;
  };
  await call('admin/login', { password: 'trim-session-password' });
  await call('sessions', { date: '2000-01-01', title: 'Unused extra games', totalRounds: 3 });
  const session = async () => (await call('state')).sessions[0];
  const path = `sessions/${(await session()).id}`;
  for (const [i, points] of ['10', '-10', '0', '0'].entries()) {
    await call('players', { name: `Trim${i}` });
    await call(path + '/join', {});
    await call(path + '/result', { startGame: 1, endGame: 1, points, version: 0 });
  }
  let s = await session();
  await call(path + '/settle', { version: s.version }, 409);
  await call(
    path + '/settle',
    { version: s.version, revision: s.revision - 1, trimToRounds: 1 },
    409,
  );
  assert.equal((await session()).total_rounds, 3);
  const first = s.participants[0];
  await call(path + '/result', {
    playerId: first.id,
    entryId: first.entries[0].id,
    startGame: 1,
    endGame: 1,
    points: '11',
    version: first.result_version,
  });
  await call(path + '/settle', { version: s.version, revision: s.revision, trimToRounds: 1 }, 409);
  s = await session();
  await call(path + '/settle', { version: s.version, revision: s.revision, trimToRounds: 1 }, 400);
  assert.equal((await session()).total_rounds, 3); // Validation failure must not trim.
  await call(path + '/result', {
    playerId: first.id,
    entryId: first.entries[0].id,
    startGame: 1,
    endGame: 1,
    points: '10',
    version: s.participants[0].result_version,
  });
  s = await session();
  await call(path + '/settle', { version: s.version, revision: s.revision, trimToRounds: 1 });
  s = await session();
  assert.equal(s.status, 'settled');
  assert.equal(s.total_rounds, 1);
  assert.equal(s.participants.flatMap((p) => p.entries).length, 4);
  await call(path + '/reopen', { version: s.version });
  s = await session();
  await call(path + '/settings', { version: s.version, totalRounds: 3 });
  s = await session();
  // A second game reported as all zeros is still a real reported game.
  for (const p of s.participants)
    await call(path + '/result', {
      playerId: p.id,
      startGame: 2,
      endGame: 2,
      points: '0',
      version: p.result_version,
    });
  s = await session();
  await call(path + '/settle', { version: s.version, revision: s.revision, trimToRounds: 1 }, 409);
  await call(path + '/settle', { version: s.version, revision: s.revision, trimToRounds: 2 });
  s = await session();
  assert.equal(s.total_rounds, 2);
  assert.equal(s.status, 'settled');
  assert.equal(s.participants.flatMap((p) => p.entries).length, 8);
});

test('session settings save metadata atomically and keep settled scoring locked', async (t) => {
  const password = 'settings-metadata-test';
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
    cookie = response.headers.get('set-cookie')?.split(';')[0] || cookie;
    const data = await response.json();
    assert.equal(response.status, expected, JSON.stringify(data));
    return data;
  };
  await call('admin/login', { password });
  await call('sessions', { date: '2000-01-01', title: 'Original' });
  const session = async () => (await call('state')).sessions[0];
  const path = `sessions/${(await session()).id}`;
  await call(path + '/settings', {
    version: 0,
    title: 'New name',
    date: '2000-02-02',
    startTime: '12:30',
    totalRounds: 2,
  });
  let saved = await session();
  assert.equal(saved.title, 'New name');
  assert.equal(saved.date, '2000-02-02');
  assert.equal(saved.start_time, '12:30');
  assert.equal(saved.total_rounds, 2);
  await call(
    path + '/settings',
    { version: saved.version, title: 'Invalid', date: '2000-02-30' },
    400,
  );
  assert.equal((await session()).title, 'New name');
  await call(path + '/settings', { version: 0, title: 'Stale' }, 409);
  db.prepare("UPDATE sessions SET status='settled' WHERE id=?").run(saved.id);
  saved = await session();
  await call(path + '/settings', {
    version: saved.version,
    title: 'Settled name',
    date: '2000-03-03',
    startTime: null,
  });
  saved = await session();
  assert.equal(saved.status, 'settled');
  assert.equal(saved.title, 'Settled name');
  assert.equal(saved.date, '2000-03-03');
  assert.equal(saved.start_time, null);
  await call(path + '/settings', { version: saved.version, totalRounds: 3 }, 409);
  await call('admin/logout', {});
  await call(path + '/settings', { version: saved.version, title: 'Unauthorized' }, 403);
});
