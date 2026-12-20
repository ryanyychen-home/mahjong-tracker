import { test } from 'node:test';
import assert from 'node:assert/strict';
import { enableLightDismiss, enableLongPress, enableLayerEscape } from '../public/dialog.js';

const emit = (target, type, properties = {}) => {
  const event = new Event(type, { cancelable: true });
  Object.assign(event, properties);
  target.dispatchEvent(event);
  return event;
};

test('Escape returns once per press and preserves inner controls that already handle it', () => {
  const dialog = new EventTarget();
  let returns = 0;
  enableLayerEscape(dialog, () => returns++);
  assert.equal(emit(dialog, 'keydown', { key: 'Escape' }).defaultPrevented, true);
  assert.equal(returns, 1);
  assert.equal(emit(dialog, 'keydown', { key: 'Escape', repeat: true }).defaultPrevented, true);
  assert.equal(returns, 1);
  const handled = new Event('keydown', { cancelable: true });
  Object.assign(handled, { key: 'Escape' });
  handled.preventDefault();
  dialog.dispatchEvent(handled);
  assert.equal(returns, 1);
  emit(dialog, 'keydown', { key: 'Enter' });
  assert.equal(returns, 1);
});

test('long press opens once, suppresses its retargeted click, and preserves taps and keyboard clicks', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const doc = new EventTarget();
  const button = new EventTarget();
  button.ownerDocument = doc;
  let activations = 0;
  enableLongPress(button, () => activations++);
  const pointer = { pointerId: 1, button: 0, isPrimary: true, clientX: 50, clientY: 50 };
  const start = () => {
    emit(doc, 'pointerdown', pointer);
    emit(button, 'pointerdown', pointer);
  };
  start();
  t.mock.timers.tick(200);
  emit(doc, 'pointerup', pointer);
  t.mock.timers.tick(1000);
  assert.equal(activations, 0);
  assert.equal(emit(doc, 'click', { detail: 1 }).defaultPrevented, false);
  start();
  t.mock.timers.tick(650);
  assert.equal(activations, 1);
  t.mock.timers.tick(2000);
  assert.equal(activations, 1);
  emit(doc, 'pointerup', pointer);
  assert.equal(emit(doc, 'click', { detail: 1 }).defaultPrevented, true);
  assert.equal(emit(doc, 'click', { detail: 0 }).defaultPrevented, false);
  start();
  emit(doc, 'pointerup', pointer);
  assert.equal(emit(doc, 'click', { detail: 1 }).defaultPrevented, false);
  assert.equal(emit(button, 'contextmenu').defaultPrevented, true);
});

test('movement, cancelled touches, leaving, multitouch, and backgrounding cancel pending long presses', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const doc = new EventTarget();
  const button = new EventTarget();
  button.ownerDocument = doc;
  doc.defaultView = new EventTarget();
  let activations = 0;
  enableLongPress(button, () => activations++);
  const pointer = { pointerId: 1, button: 0, isPrimary: true, clientX: 50, clientY: 50 };
  for (const cancel of [
    () => emit(doc, 'pointermove', { ...pointer, clientY: 65 }),
    () => emit(doc, 'pointercancel', pointer),
    () => emit(button, 'pointerleave', pointer),
    () => emit(doc, 'pointerdown', { ...pointer, pointerId: 2 }),
    () => emit(doc.defaultView, 'blur'),
    () => {
      doc.hidden = true;
      emit(doc, 'visibilitychange');
    },
  ]) {
    emit(doc, 'pointerdown', pointer);
    emit(button, 'pointerdown', pointer);
    t.mock.timers.tick(200);
    cancel();
    t.mock.timers.tick(1000);
    assert.equal(activations, 0);
  }
  emit(button, 'pointerdown', { ...pointer, button: 2 });
  t.mock.timers.tick(1000);
  assert.equal(activations, 0);
});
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

test('backdrop dismissal can return to a parent popup without closing it twice', () => {
  const doc = new EventTarget(),
    dialog = new EventTarget();
  dialog.ownerDocument = doc;
  dialog.open = true;
  dialog.getBoundingClientRect = () => ({ left: 20, right: 300, top: 40, bottom: 600 });
  dialog.close = () => assert.fail('Returning to settings should keep the dialog open');
  let returns = 0;
  enableLightDismiss(dialog, () => returns++);
  for (let expected = 1; expected <= 2; expected++) {
    emit(doc, 'pointerdown', { clientX: 5, clientY: 5, pointerId: expected });
    emit(doc, 'pointerup', { clientX: 5, clientY: 5, pointerId: expected });
    assert.equal(returns, expected);
    const click = emit(doc, 'click', { clientX: 5, clientY: 5, detail: 1 });
    assert.equal(click.defaultPrevented, true);
    assert.equal(returns, expected);
    assert.equal(dialog.open, true);
  }
});
