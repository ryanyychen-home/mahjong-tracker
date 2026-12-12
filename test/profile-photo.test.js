import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { createApp } from '../src/server.js';
import { avatarStorage } from '../src/avatars.js';
import { playerAvatars } from '../public/ui.js';

const pngPhoto = (background, width = 256) =>
  sharp({ create: { width, height: 256, channels: 3, background } })
    .png()
    .toBuffer();

test('profile photos replace one ID-named file and follow the player through a rename', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'mahjong-profile-photo-'));
  const avatars = join(directory, 'avatars');
  const password = 'profile-photo-test-password';
  const { server, db } = createApp({ dbPath: join(directory, 'mahjong.sqlite'), password });
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    db.close();
    rmSync(directory, { recursive: true, force: true });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const api = `http://127.0.0.1:${server.address().port}/api/`;
  const client = () => {
    let cookie = '';
    return async (path, body, status = 200) => {
      const response = await fetch(api + path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { cookie, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (response.headers.has('set-cookie'))
        cookie = response.headers.get('set-cookie').split(';')[0];
      const value = await response.json();
      assert.equal(response.status, status, JSON.stringify(value));
      return value;
    };
  };
  const alice = client();
  const bob = client();
  await alice('players', { name: 'Alice' });
  await bob('players', { name: 'Bob' });
  const { playerId } = await alice('state');
  const endpoint = `avatars/${playerId}`;
  assert.ok(playerId);
  assert.equal((await fetch(api + endpoint)).status, 404);
  assert.match(playerAvatars([{ id: playerId, name: 'Alice' }], playerId), />A<\/span>/);

  await alice('admin/login', { password });
  await alice('sessions', { date: '2026-12-12', title: 'Profile photos', totalRounds: 1 });
  const { sessions } = await alice('state');
  await alice(`sessions/${sessions[0].id}/join`, {});

  const firstPhoto = await pngPhoto('green');
  const replacement = await pngPhoto('red');
  const post = (png) => ({ playerId, png: png.toString('base64') });
  await bob('profile/avatar', post(firstPhoto), 409);
  const original = await alice('profile/avatar', post(firstPhoto));
  const originalUrl = `${api}${endpoint}?v=${original.avatarVersion}`;
  const originalResponse = await fetch(originalUrl);
  assert.equal(originalResponse.headers.get('content-type'), 'image/webp');
  assert.match(originalResponse.headers.get('cache-control'), /immutable/);
  const originalBytes = Buffer.from(await originalResponse.arrayBuffer());
  const { width, height, format } = await sharp(originalBytes).metadata();
  assert.deepEqual({ width, height, format }, { width: 256, height: 256, format: 'webp' });

  const latest = await alice('profile/avatar', post(replacement));
  assert.notEqual(latest.avatarVersion, original.avatarVersion);
  await alice('profile/avatar', post(Buffer.from('not an image')), 400);
  await alice('profile/avatar', post(await pngPhoto('red', 257)), 400);
  const staleResponse = await fetch(originalUrl);
  assert.equal(staleResponse.headers.get('cache-control'), 'no-store');
  const replacementBytes = Buffer.from(await staleResponse.arrayBuffer());
  assert.notDeepEqual(replacementBytes, originalBytes);
  assert.equal((await sharp(replacementBytes).metadata()).format, 'webp');
  assert.deepEqual(readdirSync(avatars), [`${playerId}.webp`]);
  assert.deepEqual(readFileSync(join(avatars, `${playerId}.webp`)), replacementBytes);

  await alice('profile/update', { playerId, name: 'Alice Chen', version: 1 });
  const state = await bob('state');
  const player = state.players.find((p) => p.id === playerId);
  assert.equal(player.name, 'Alice Chen');
  assert.equal(player.avatarVersion, latest.avatarVersion);
  const participants = state.sessions[0].participants;
  assert.equal(participants[0].avatarVersion, latest.avatarVersion);
  assert.ok(
    playerAvatars(participants, playerId).includes(`/api/${endpoint}?v=${latest.avatarVersion}`),
  );
  assert.deepEqual(readdirSync(avatars), [`${playerId}.webp`]);
});

test('a failed photo replacement removes the temporary file', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'mahjong-photo-rename-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  mkdirSync(join(directory, 'blocked.webp'));
  const storage = avatarStorage(directory);
  assert.throws(() => storage.replace('blocked', Buffer.from('photo bytes')));
  assert.deepEqual(readdirSync(directory), ['blocked.webp']);
});
