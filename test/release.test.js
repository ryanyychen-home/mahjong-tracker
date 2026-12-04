import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

test('release pins one immutable digest without changing other deployment settings', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'mahjong-release-'));
  const script = resolve('scripts/update-image.js');
  try {
    mkdirSync(join(cwd, 'k8s'));
    const path = join(cwd, 'k8s/kustomization.yaml');
    const original = readFileSync('k8s/kustomization.yaml', 'utf8');
    writeFileSync(path, original);
    const digest = 'sha256:' + 'a'.repeat(64);
    const result = spawnSync(process.execPath, [script, digest], { cwd });
    assert.equal(result.status, 0, result.stderr.toString());
    const updated = readFileSync(path, 'utf8');
    assert.equal(updated, original.replace(/sha256:[a-f0-9]{64}/, digest));
    for (const invalid of ['latest', 'sha256:abc', digest + '\nmalformed']) {
      assert.notEqual(spawnSync(process.execPath, [script, invalid], { cwd }).status, 0);
      assert.equal(readFileSync(path, 'utf8'), updated);
    }
    writeFileSync(path, updated + `    digest: ${digest}\n`);
    assert.notEqual(spawnSync(process.execPath, [script, digest], { cwd }).status, 0);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
