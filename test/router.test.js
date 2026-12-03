import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveRoute, isAppPath, legacyDestination } from '../public/router.js';
import { createApp } from '../src/server.js';

test('SPA routes distinguish session and ranking pages and preserve old hash links', () => {
  assert.deepEqual(resolveRoute('/sessions'), { page: 'sessions', section: 'sessions' });
  assert.equal(resolveRoute('/sessions/').page, 'sessions');
  assert.deepEqual(resolveRoute('/rankings'), { page: 'rankings', section: 'rankings' });
  assert.deepEqual(resolveRoute('/payments'), { page: 'payments', section: 'payments' });
  assert.deepEqual(resolveRoute('/sessions/legacy-2026-10-22'), {
    page: 'session',
    section: 'sessions',
    id: 'legacy-2026-10-22',
  });
  assert.deepEqual(resolveRoute('/players/player-1'), {
    page: 'player',
    section: 'rankings',
    id: 'player-1',
  });
  for (const path of [
    '/style.css',
    '/api/state',
    '/sessions/one/two',
    '/missing',
    '/sessions/%2e%2e',
  ]) {
    assert.equal(isAppPath(path), false);
  }
  assert.equal(legacyDestination('#home'), '/sessions');
  assert.equal(legacyDestination('#rankings'), '/rankings');
  assert.equal(legacyDestination('#trend'), '/rankings#trend');
  assert.equal(legacyDestination('#session/legacy-2026-10-22'), '/sessions/legacy-2026-10-22');
  assert.equal(legacyDestination('#player/player-1'), '/players/player-1');
  assert.equal(legacyDestination('#invalid'), null);
});

test('direct navigation and refresh serve the SPA shell without masking missing assets or APIs', async (t) => {
  const { server, db } = createApp({
    dbPath: ':memory:',
    password: 'spa-router-test-password',
    secure: false,
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    server.close();
    db.close();
  });
  const origin = `http://127.0.0.1:${server.address().port}`;
  for (const path of [
    '/',
    '/sessions',
    '/sessions/',
    '/rankings',
    '/payments',
    '/sessions/legacy-2026-10-22',
    '/players/player-1',
  ]) {
    const response = await fetch(origin + path);
    assert.equal(response.status, 200, path);
    assert.match(response.headers.get('content-type'), /text\/html/);
    assert.match(await response.text(), /Pei了U來 麻將館/);
  }
  for (const path of ['/missing.js', '/api/missing', '/unknown-page']) {
    const response = await fetch(origin + path);
    assert.equal(response.status, 404, path);
    assert.doesNotMatch(response.headers.get('content-type') || '', /text\/html/);
  }
  const module = await fetch(origin + '/router.js');
  assert.equal(module.status, 200);
  assert.match(module.headers.get('content-type'), /javascript/);
});
