import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { brotliDecompressSync } from 'node:zlib';
import { createHash } from 'node:crypto';

const [source, parts, destination] = process.argv.slice(2);
if (!source || !parts || !destination) throw new Error('Expected source, font parts, destination');
mkdirSync(destination, { recursive: true });
for (const file of readdirSync(source).filter((name) => !name.startsWith('.'))) {
  writeFileSync(join(destination, file), readFileSync(join(source, file)));
}
const font = brotliDecompressSync(
  Buffer.concat(Array.from({ length: 4 }, (_, i) => readFileSync(join(parts, `huninn-${i}.part`)))),
);
const expected = '1bd770a5ffc0c06723b567686f8b5db5abf9ab54227f3bbc4e6fd648f4698805';
if (createHash('sha256').update(font).digest('hex') !== expected) {
  throw new Error('Huninn font checksum mismatch');
}
writeFileSync(join(destination, 'Huninn-Regular.ttf'), font);
