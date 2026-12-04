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
assert.equal(process.getuid(), 1000);
const origin = 'http://127.0.0.1:3000';
for (const path of ['/api/health', '/api/state', '/api/payments', '/sessions', '/rankings', '/payments',
  ...readdirSync('/app/public').map(file => '/' + file)]) {
  const response = await fetch(origin + path);
  assert.equal(response.status, 200, path);
  assert.ok((await response.arrayBuffer()).byteLength, path);
}
const manifest = await (await fetch(origin + '/manifest.webmanifest')).json();
assert.equal(manifest.scope, '/');
assert.equal(manifest.display, 'standalone');
console.log('Image serves all app pages, APIs, modules, icons, and font as non-root.');
JS
docker exec "$container" node src/backup.js
