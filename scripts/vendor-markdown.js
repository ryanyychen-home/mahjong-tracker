import { readFile, writeFile } from 'node:fs/promises';
const files = [
  ['node_modules/marked/lib/marked.esm.js', 'public/vendor/marked.js'],
  ['node_modules/marked/LICENSE', 'public/vendor/marked-LICENSE.md'],
  ['node_modules/dompurify/dist/purify.es.mjs', 'public/vendor/dompurify.js'],
  ['node_modules/dompurify/LICENSE', 'public/vendor/dompurify-LICENSE.txt'],
];
for (const [source, target] of files) {
  const contents = await readFile(new URL('../' + source, import.meta.url));
  if (process.argv.includes('--check')) {
    if (!(await readFile(new URL('../' + target, import.meta.url))).equals(contents))
      throw new Error(`${target} is outdated; run npm run vendor:markdown`);
  } else await writeFile(new URL('../' + target, import.meta.url), contents);
}
