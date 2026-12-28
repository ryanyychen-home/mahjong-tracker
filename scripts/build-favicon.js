import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

// Package the existing PNGs unchanged; the ICO contains all three browser sizes.
export async function buildFavicon(suffix = '') {
  if (!['', '_christmas', '_newyear'].includes(suffix)) throw new Error('Unknown icon suffix');
  const sizes = [16, 32, 64];
  const pngs = await Promise.all(
    sizes.map((size) =>
      readFile(new URL(`../public/favicon-${size}${suffix}.png`, import.meta.url)),
    ),
  );
  const header = Buffer.alloc(6 + sizes.length * 16);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(sizes.length, 4);
  let offset = header.length;
  sizes.forEach((size, i) => {
    const position = 6 + i * 16;
    header[position] = size;
    header[position + 1] = size;
    header.writeUInt16LE(1, position + 4);
    header.writeUInt16LE(32, position + 6);
    header.writeUInt32LE(pngs[i].length, position + 8);
    header.writeUInt32LE(offset, position + 12);
    offset += pngs[i].length;
  });
  await writeFile(
    new URL(`../public/favicon${suffix}.ico`, import.meta.url),
    Buffer.concat([header, ...pngs]),
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await buildFavicon(process.argv[2] || '');
