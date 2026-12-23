import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { enableDialogScrollLock } from '../public/dialog-scroll-lock.js';

test('popups lock background scroll through nested layers and restore the original position after the last dialog closes', async (t) => {
  const dom = new JSDOM(
    '<body style="width:92%"><dialog id="first"></dialog><dialog id="second"></dialog></body>',
  );
  t.after(() => dom.window.close());
  const doc = dom.window.document,
    win = dom.window,
    positions = [];
  Object.defineProperty(win, 'scrollY', { value: 540, configurable: true });
  Object.defineProperty(win, 'scrollX', { value: 0, configurable: true });
  win.scrollTo = (x, y) => positions.push([x, y]);
  const dispose = enableDialogScrollLock(doc);
  const first = doc.querySelector('#first'),
    second = doc.querySelector('#second');
  first.open = true;
  await Promise.resolve();
  assert.equal(doc.body.style.position, 'fixed');
  assert.equal(doc.body.style.top, '-540px');
  assert.equal(doc.documentElement.style.overflow, 'hidden');
  first.innerHTML = '<div>Next popup layer</div>';
  await Promise.resolve();
  assert.equal(doc.body.style.top, '-540px');
  assert.equal(positions.length, 0);
  second.open = true;
  first.open = false;
  await Promise.resolve();
  assert.equal(doc.body.style.position, 'fixed');
  assert.equal(positions.length, 0);
  second.open = false;
  await Promise.resolve();
  assert.equal(doc.body.style.position, '');
  assert.equal(doc.body.style.width, '92%');
  assert.equal(doc.documentElement.style.overflow, '');
  assert.deepEqual(positions, [[0, 540]]);
  dispose();
});
