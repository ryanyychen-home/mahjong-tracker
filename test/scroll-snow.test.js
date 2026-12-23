import { test } from 'node:test';
import assert from 'node:assert/strict';
import { enableScrollSnowDimming } from '../public/scroll-snow.js';

test('snow dims only during page movement, restores after scrolling stops, and ignores popup scrolling', () => {
  const view = new EventTarget(),
    classes = new Set(),
    timers = new Map();
  let counter = 0,
    popup = false;
  view.setTimeout = (callback) => {
    timers.set(++counter, callback);
    return counter;
  };
  view.clearTimeout = (id) => timers.delete(id);
  const doc = {
    defaultView: view,
    querySelector: () => popup,
    documentElement: {
      classList: { add: (key) => classes.add(key), remove: (key) => classes.delete(key) },
    },
  };
  const dispose = enableScrollSnowDimming(doc);
  view.dispatchEvent(new Event('scroll'));
  assert.ok(classes.has('is-page-scrolling'));
  view.dispatchEvent(new Event('scroll'));
  assert.equal(timers.size, 1);
  [...timers.values()][0]();
  assert.equal(classes.has('is-page-scrolling'), false);
  popup = true;
  view.dispatchEvent(new Event('scroll'));
  assert.equal(classes.has('is-page-scrolling'), false);
  popup = false;
  view.dispatchEvent(new Event('scroll'));
  dispose();
  assert.equal(classes.has('is-page-scrolling'), false);
  assert.equal(timers.size, 0);
});
