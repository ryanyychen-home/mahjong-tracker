import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { createApp } from '../src/server.js';
import { createMetrics } from '../src/metrics.js';

test('internal scrape reports app activity and keeps request data out of labels', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'mahjong-metrics-'));
  const metrics = createMetrics();
  const { server, db } = createApp({
    dbPath: join(directory, 'mahjong.sqlite'),
    password: 'disposable-metrics-test-password',
    metrics,
  });
  t.after(async () => {
    await Promise.all(
      [server, metrics.server].map((http) => new Promise((done) => http.close(done))),
    );
    db.close();
    rmSync(directory, { recursive: true, force: true });
  });
  await Promise.all(
    [server, metrics.server].map(
      (http) => new Promise((done) => http.listen(0, '127.0.0.1', done)),
    ),
  );
  const app = `http://127.0.0.1:${server.address().port}`;
  const internal = `http://127.0.0.1:${metrics.server.address().port}`;
  let cookie = '';
  const request = async (path, body, status = 200) => {
    const response = await fetch(app + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { cookie, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const assignedCookie = response.headers.get('set-cookie');
    if (assignedCookie) cookie = assignedCookie.split(';')[0];
    assert.equal(response.status, status, path);
    return response;
  };
  await request('/metrics', undefined, 404);
  assert.equal((await fetch(internal + '/api/state')).status, 404);
  assert.equal((await fetch(internal + '/metrics', { method: 'POST' })).status, 405);

  await request('/api/players', { name: 'Photo tester' });
  const firstState = await request('/api/state?secret-query=example');
  const json = await firstState.text();
  const { playerId } = JSON.parse(json);
  await request('/api/sessions/private-session-id/join', {}, 404);
  await request('/api/profile/avatar', { playerId, png: 'invalid' }, 400);
  const png = await sharp({ create: { width: 256, height: 256, channels: 3, background: '#246' } })
    .png()
    .toBuffer();
  const upload = { playerId, png: png.toString('base64') };
  const blocked = join(directory, 'avatars', `${playerId}.webp`);
  mkdirSync(blocked, { recursive: true });
  const logging = t.mock.method(console, 'error', () => {});
  await request('/api/profile/avatar', upload, 500);
  rmSync(blocked, { recursive: true });
  await request('/api/profile/avatar', upload);

  db.exec('PRAGMA query_only=ON');
  await request('/api/players', { name: 'Second' }, 500);
  db.exec('PRAGMA query_only=OFF');
  logging.mock.restore();

  const scrape = await fetch(internal + '/metrics');
  assert.equal(scrape.status, 200);
  assert.match(scrape.headers.get('content-type'), /text\/plain/);
  const samples = await scrape.text();
  assert.match(
    samples,
    /mahjong_http_requests_total\{route="\/api\/state",method="GET",status_class="2xx"\} 1/,
  );
  assert.match(
    samples,
    /mahjong_http_request_duration_seconds_count\{route="\/api\/sessions\/:id\/join",method="POST"\} 1/,
  );
  assert.ok(samples.includes(`mahjong_state_response_size_bytes_sum ${Buffer.byteLength(json)}\n`));
  assert.match(samples, /mahjong_sqlite_errors_total\{operation="write",reason="read_only"\} 1/);
  for (const outcome of ['success', 'invalid_image', 'storage_error']) {
    assert.ok(samples.includes(`mahjong_avatar_uploads_total{outcome="${outcome}"} 1\n`));
  }
  assert.match(samples, /^process_resident_memory_bytes [1-9]\d*/m);
  assert.match(samples, /^nodejs_eventloop_lag_seconds /m);
  for (const value of [playerId, 'Photo tester', 'private-session-id', 'secret-query']) {
    assert.ok(!samples.includes(value));
  }
});
