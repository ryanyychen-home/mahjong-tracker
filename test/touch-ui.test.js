import { test } from 'node:test';
import assert from 'node:assert/strict';
import { enableLightDismiss } from '../public/dialog.js';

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
