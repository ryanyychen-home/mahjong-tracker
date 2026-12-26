import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
const root = new URL('../public/', import.meta.url);
test('New Year pack matches default sizes, opacity, silhouette and blue base pixels', async () => {
  for (const name of [
    'logo.png',
    'icon-192.png',
    'icon-512.png',
    'icon-maskable-192.png',
    'icon-maskable-512.png',
    'apple-touch-icon.png',
    'apple-touch-icon-v2.png',
    'favicon-16.png',
    'favicon-32.png',
    'favicon-64.png',
  ]) {
    const original = sharp(await readFile(new URL(name, root)));
    const seasonal = sharp(await readFile(new URL(name.replace('.png', '_newyear.png'), root)));
    const a = await original.metadata(),
      b = await seasonal.metadata();
    assert.deepEqual([b.width, b.height, b.hasAlpha], [a.width, a.height, a.hasAlpha], name);
    const first = await original.ensureAlpha().raw().toBuffer(),
      second = await seasonal.ensureAlpha().raw().toBuffer();
    let basePixels = 0;
    for (let y = 0; y < a.height; y++)
      for (let x = 0; x < a.width; x++) {
        const i = (y * a.width + x) * 4;
        if (a.hasAlpha) assert.equal(second[i + 3], first[i + 3], `${name} contour`);
        if (y > a.height * 0.6 && first[i + 2] > first[i] + 30 && first[i + 1] > first[i] + 10) {
          assert.deepEqual(
            second.subarray(i, i + 3),
            first.subarray(i, i + 3),
            `${name} blue edge`,
          );
          basePixels++;
        }
      }
    assert.ok(basePixels > 0, name);
    if (name.includes('maskable'))
      assert.deepEqual(
        [...second.subarray(0, 3)],
        [...first.subarray(0, 3)],
        'cream safe area matches default',
      );
  }
});
test('New Year manifest preserves app identity and references a complete icon set', async () => {
  const original = JSON.parse(await readFile(new URL('manifest.webmanifest', root), 'utf8'));
  const seasonal = JSON.parse(
    await readFile(new URL('manifest_newyear.webmanifest', root), 'utf8'),
  );
  assert.equal(seasonal.id, original.id);
  assert.equal(seasonal.start_url, original.start_url);
  assert.equal(seasonal.icons.length, 4);
  for (const icon of seasonal.icons) {
    assert.match(icon.src, /_newyear\.png\?v=2$/);
    const meta = await sharp(
      await readFile(new URL(icon.src.slice(1).split('?')[0], root)),
    ).metadata();
    assert.equal(`${meta.width}x${meta.height}`, icon.sizes);
  }
  const ico = await readFile(new URL('favicon_newyear.ico', root));
  assert.equal(ico.readUInt16LE(2), 1);
  assert.equal(ico.readUInt16LE(4), 3);
  for (let n = 0; n < 3; n++) {
    const p = 6 + n * 16;
    const len = ico.readUInt32LE(p + 8),
      offset = ico.readUInt32LE(p + 12);
    const meta = await sharp(ico.subarray(offset, offset + len)).metadata();
    assert.equal(meta.width, [16, 32, 64][n]);
  }
});
