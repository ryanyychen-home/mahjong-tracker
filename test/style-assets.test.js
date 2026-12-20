import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inlineStyleImages } from '../src/style-assets.js';

const svg = '<svg xmlns="http://www.w3.org/2000/svg"><path fill="#f00" d="M0 0"/></svg>';
test('small CSS decorations are embedded together, with safe encoding and duplicate reads avoided', () => {
  const reads = [];
  const css = inlineStyleImages("a{background:url('/hat.svg')}b{mask:url(/hat.svg)}", (path) => {
    reads.push(path);
    return Buffer.from(svg);
  });
  assert.deepEqual(reads, ['/hat.svg']);
  assert.equal((css.match(/data:image\/svg\+xml,/g) || []).length, 2);
  assert.ok(css.includes(encodeURIComponent(svg)));
  assert.ok(css.includes('%23f00'));
  assert.doesNotMatch(css, /url\(['"]?\/hat/);
});

test('missing, large, remote and non-SVG assets preserve normal loading without reading outside public', () => {
  const css = `a{background:url('/large.svg'),url('/missing.svg'),url('https://other.example/x.svg'),url('/photo.png'),url('/../secret.svg')}`;
  const reads = [];
  const result = inlineStyleImages(css, (path) => {
    reads.push(path);
    if (path === '/missing.svg') throw new Error('missing');
    return Buffer.alloc(20 * 1024);
  });
  assert.equal(result, css);
  assert.deepEqual(reads, ['/large.svg', '/missing.svg']);
});
