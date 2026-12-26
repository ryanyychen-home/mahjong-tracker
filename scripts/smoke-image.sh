#!/usr/bin/env bash
set -euo pipefail
image=${1:?Expected a Docker image}
container=$(docker run -d --read-only --cap-drop=ALL --security-opt=no-new-privileges \
  --tmpfs /data:rw,uid=1000,gid=1000,mode=0700 \
  --tmpfs /backups:rw,uid=1000,gid=1000,mode=0700 \
  -e ADMIN_PASSWORD=disposable-image-smoke-password "$image")
cleanup() {
  docker logs "$container"
  docker rm -f "$container" >/dev/null
}
trap cleanup EXIT
for attempt in {1..30}; do
  if docker exec "$container" node -e \
    'fetch("http://127.0.0.1:3000/api/health").then(r => { if (!r.ok) process.exit(1); }).catch(() => process.exit(1))'; then
    break
  fi
  sleep 1
done
docker exec -i "$container" node --input-type=module <<'JS'
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import sharp from 'sharp';
import { seasonConfig } from '/app/src/season.js';
assert.equal(process.getuid(), 1000);
const origin = 'http://127.0.0.1:3000';
const publicRoot = '/app/public';
const activeSeason = seasonConfig().mode;
const home = await (await fetch(origin + '/sessions')).text();
assert.ok(home.includes(`data-season="${activeSeason}"`));
console.log(`Packaged startup theme: ${activeSeason}`);
function publicFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return publicFiles(path);
    return entry.isFile() ? ['/' + relative(publicRoot, path).split(sep).join('/')] : [];
  });
}
for (const path of ['/api/health', '/api/state', '/api/payments', '/sessions', '/rankings', '/profile', '/payments', '/install',
  ...publicFiles(publicRoot)]) {
  const response = await fetch(origin + path);
  assert.equal(response.status, 200, path);
  assert.ok((await response.arrayBuffer()).byteLength, path);
}
for (const path of ['/vendor', '/vendor/']) {
  const response = await fetch(origin + path);
  assert.equal(response.status, 404, path);
}
const manifest = await (await fetch(origin + '/manifest.webmanifest')).json();
assert.equal(manifest.scope, '/');
assert.equal(manifest.display, 'standalone');
const post = (path, body, cookie = '') => fetch(origin + path, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', cookie },
  body: JSON.stringify(body),
});
const created = await post('/api/players', { name: 'Photo tester' });
assert.equal(created.status, 200);
const cookie = created.headers.get('set-cookie').split(';')[0];
const { playerId } = await (await fetch(origin + '/api/state', { headers: { cookie } })).json();
const file = await sharp({ create: { width: 256, height: 256, channels: 3, background: '#246' } })
  .png().toBuffer();
const uploaded = await post('/api/profile/avatar', { playerId, png: file.toString('base64') }, cookie);
assert.equal(uploaded.status, 200);
const { avatarVersion } = await uploaded.json();
const photo = await fetch(origin + '/api/avatars/' + playerId + '?v=' + avatarVersion);
assert.equal(photo.status, 200);
assert.equal(photo.headers.get('content-type'), 'image/webp');
assert.equal((await sharp(Buffer.from(await photo.arrayBuffer())).metadata()).format, 'webp');
assert.deepEqual(readdirSync('/data/avatars'), [playerId + '.webp']);
console.log('Image serves all app pages, APIs, modules, icons, and font as non-root.');
JS
docker exec "$container" node src/backup.js
