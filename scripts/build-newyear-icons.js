// Rebuild New Year artwork using each default icon as its geometry/base template.
import { readFile, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { format } from 'prettier';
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
const sizes = [16, 32, 64];
const pngs = await Promise.all(
  sizes.map((size) => readFile(new URL(`favicon-${size}_newyear.png`, root))),
);
const header = Buffer.alloc(6 + sizes.length * 16);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(sizes.length, 4);
let offset = header.length;
sizes.forEach((size, i) => {
  const p = 6 + i * 16;
  header[p] = size;
  header[p + 1] = size;
  header.writeUInt16LE(1, p + 4);
  header.writeUInt16LE(32, p + 6);
  header.writeUInt32LE(pngs[i].length, p + 8);
  header.writeUInt32LE(offset, p + 12);
  offset += pngs[i].length;
});
await writeFile(new URL('favicon_newyear.ico', root), Buffer.concat([header, ...pngs]));
const logo = await readFile(new URL('logo_newyear.png', root));
await writeFile(
  new URL('favicon_newyear.svg', root),
  await format(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256"><image width="256" height="256" href="data:image/png;base64,${logo.toString('base64')}"/></svg>`,
    { parser: 'html' },
  ),
);
const manifest = JSON.parse(await readFile(new URL('manifest.webmanifest', root), 'utf8'));
for (const icon of manifest.icons) icon.src = icon.src.replace('.png', '_newyear.png?v=1');
await writeFile(
  new URL('manifest_newyear.webmanifest', root),
  JSON.stringify(manifest, null, 2) + '\n',
);
console.log('Built 12 New Year icon files and manifest using default icon templates.');
