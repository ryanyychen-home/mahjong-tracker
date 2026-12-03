import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

test('deployment reconstructs the exact self-hosted font and copies public assets', () => {
  const root = mkdtempSync(join(tmpdir(), 'mahjong-assets-'));
  try {
    const source = join(root, 'source');
    const destination = join(root, 'public');
    mkdirSync(source);
    writeFileSync(join(source, 'index.html'), '<html lang="zh-Hant">麻將館</html>');
    const result = spawnSync(process.execPath, [
      'src/prepare-public.js',
      source,
      'k8s/font',
      destination,
    ]);
    assert.equal(result.status, 0, result.stderr.toString());
    assert.deepEqual(
      readFileSync(join(destination, 'Huninn-Regular.ttf')),
      readFileSync('public/Huninn-Regular.ttf'),
    );
    assert.deepEqual(
      readFileSync(join(destination, 'index.html')),
      readFileSync(join(source, 'index.html')),
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
