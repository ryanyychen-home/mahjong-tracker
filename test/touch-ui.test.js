import { test } from 'node:test';
import assert from 'node:assert/strict';
import { enableLightDismiss } from '../public/dialog.js';
import { enableSwipeRefresh } from '../public/swipe-refresh.js';

const emit = (target, type, properties = {}) => {
  const event = new Event(type, { cancelable: true });
  Object.assign(event, properties);
  target.dispatchEvent(event);
  return event;
};
test('outside touch dismisses every reused popup; inside gestures and keyboard clicks do not', () => {
  const doc = new EventTarget(),
    dialog = new EventTarget();
  dialog.ownerDocument = doc;
  dialog.open = true;
  dialog.getBoundingClientRect = () => ({ left: 20, right: 300, top: 40, bottom: 600 });
  dialog.close = () => {
    dialog.open = false;
    dialog.dispatchEvent(new Event('close'));
  };
  enableLightDismiss(dialog);
  const point = (x, y) => ({ clientX: x, clientY: y, identifier: 1 });
  const touch = (from, to) => {
    emit(doc, 'touchstart', { touches: [from] });
    emit(doc, 'touchend', { changedTouches: [to] });
  };
  touch(point(80, 80), point(100, 100));
  assert.equal(dialog.open, true);
  touch(point(80, 80), point(5, 5));
  assert.equal(dialog.open, true);
  emit(doc, 'click', { clientX: 5, clientY: 5, detail: 1 });
  assert.equal(dialog.open, true);
  touch(point(5, 5), point(5, 5));
  assert.equal(dialog.open, false);
  const synthetic = emit(doc, 'click', { clientX: 5, clientY: 5, detail: 1 });
  assert.equal(synthetic.defaultPrevented, true);
  // Same native dialog is reused for the second switching-profile confirmation.
  dialog.open = true;
  touch(point(5, 5), point(5, 5));
  assert.equal(dialog.open, false);
  dialog.open = true;
  emit(doc, 'pointerdown', { clientX: 5, clientY: 5, pointerId: 1 });
  emit(doc, 'pointerup', { clientX: 5, clientY: 5, pointerId: 1 });
  assert.equal(dialog.open, false);
  emit(doc, 'click', { clientX: 5, clientY: 5, detail: 1 });
  dialog.open = true;
  emit(doc, 'click', { clientX: 0, clientY: 0, detail: 0 });
  assert.equal(dialog.open, true);
});

test('refresh gestures are touch-only, edge-only, and ignored in popups or editable controls', async (t) => {
  const oldDocument = globalThis.document,
    oldWindow = globalThis.window;
  const doc = new EventTarget();
  let modal = false;
  const editable = { closest: () => true },
    normal = { closest: () => null };
  doc.querySelector = () => (modal ? {} : null);
  doc.documentElement = { scrollHeight: 2000 };
  doc.createElement = () => ({ dataset: {}, setAttribute() {}, hidden: true });
  let indicator;
  doc.body = {
    append: (element) => {
      indicator = element;
    },
  };
  globalThis.document = doc;
  globalThis.window = { scrollY: 0, innerHeight: 800 };
  t.after(() => {
    globalThis.document = oldDocument;
    globalThis.window = oldWindow;
  });
  let refreshed = 0;
  enableSwipeRefresh(async () => {
    refreshed++;
  });
  const gesture = async (dy, target = normal) => {
    const start = new Event('touchstart');
    Object.defineProperty(start, 'target', { value: target });
    start.touches = [{ clientX: 50, clientY: 200 }];
    doc.dispatchEvent(start);
    emit(doc, 'touchmove', { touches: [{ clientX: 50, clientY: 200 + dy }] });
    emit(doc, 'touchend');
    await new Promise(setImmediate);
  };
  await gesture(120);
  assert.equal(refreshed, 1);
  assert.equal(indicator.hidden, true);
  window.scrollY = 1200;
  await gesture(-120);
  assert.equal(refreshed, 2);
  window.scrollY = 500;
  await gesture(-120);
  assert.equal(refreshed, 2);
  window.scrollY = 0;
  await gesture(-120);
  assert.equal(refreshed, 2);
  await gesture(30);
  assert.equal(refreshed, 2);
  await gesture(120, editable);
  assert.equal(refreshed, 2);
  modal = true;
  await gesture(120);
  assert.equal(refreshed, 2);
  modal = false;
  emit(doc, 'pointerdown', { clientX: 50, clientY: 200, pointerType: 'mouse' });
  emit(doc, 'pointerup', { clientX: 50, clientY: 400, pointerType: 'mouse' });
  assert.equal(refreshed, 2);
  doc.documentElement.scrollHeight = 800;
  await gesture(-120);
  assert.equal(refreshed, 3);
});
