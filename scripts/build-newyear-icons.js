import { buildFavicon } from './build-favicon.js';
// Rebuild New Year artwork using each default icon as its geometry/base template.
import { readFile, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { fileURLToPath } from 'node:url';
const source = new URL('../assets/seasonal/newyear-2027/source/logo_newyear.png', import.meta.url);
const root = new URL('../public/', import.meta.url);
const names = [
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
];
const cream = '#fff7ec';
const artwork = await readFile(source);
for (const name of names) {
  const ref = sharp(await readFile(new URL(name, root)));
  const metadata = await ref.metadata();
  const size = metadata.width;
  const template = await ref.ensureAlpha().raw().toBuffer();
  const maskable = name.includes('maskable');
  let rendered;
  if (maskable) {
    // Match the original's centered ~56% tile and fully opaque cream safe area.
    const tile = Math.round(size * 0.56);
    const layer = await sharp(await readFile(new URL('icon-512_newyear.png', root)))
      .resize(tile, tile)
      .png()
      .toBuffer();
    rendered = await sharp({
      create: {
        width: size,
        height: size,
        channels: 4,
        background: { r: template[0], g: template[1], b: template[2], alpha: 1 },
      },
    })
      .composite([{ input: layer, gravity: 'centre' }])
      .raw()
      .toBuffer();
  } else {
    rendered = await sharp(artwork)
      .resize(size, size)
      .flatten({ background: cream })
      .ensureAlpha()
      .raw()
      .toBuffer();
  }
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      // The default already has the approved blue depth, including its curved ends.
      if (
        y > size * 0.6 &&
        template[i + 2] > template[i] + 30 &&
        template[i + 1] > template[i] + 10
      ) {
        rendered[i] = template[i];
        rendered[i + 1] = template[i + 1];
        rendered[i + 2] = template[i + 2];
      }
      if (metadata.hasAlpha) rendered[i + 3] = template[i + 3];
    }
  let output = sharp(rendered, { raw: { width: size, height: size, channels: 4 } });
  if (!metadata.hasAlpha) output = output.flatten({ background: cream }).removeAlpha();
  await output.png().toFile(fileURLToPath(new URL(name.replace('.png', '_newyear.png'), root)));
}
await buildFavicon('_newyear');
const manifest = JSON.parse(await readFile(new URL('manifest.webmanifest', root), 'utf8'));
for (const icon of manifest.icons) icon.src = icon.src.replace('.png', '_newyear.png?v=2');
await writeFile(
  new URL('manifest_newyear.webmanifest', root),
  JSON.stringify(manifest, null, 2) + '\n',
);
console.log('Built 11 New Year icon files and manifest using default icon templates.');
