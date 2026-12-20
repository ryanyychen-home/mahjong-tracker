import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  pendingControl,
  revealResize,
  enableInlineReveals,
} from '../public/interaction-feedback.js';

function control(disabled = false, busy = null) {
  const attributes = new Map(busy === null ? [] : [['aria-busy', busy]]);
  return {
    disabled,
    getAttribute: (key) => attributes.get(key) ?? null,
    setAttribute: (key, value) => attributes.set(key, value),
    removeAttribute: (key) => attributes.delete(key),
  };
}

test('pending feedback is immediate and restores the original state after failed requests', async () => {
  const button = control();
  const done = pendingControl(button);
  assert.equal(button.disabled, true);
  assert.equal(button.getAttribute('aria-busy'), 'true');
  await assert.rejects(async () => {
    try {
      throw new Error('Network unavailable');
    } finally {
      done();
    }
  });
  assert.equal(button.disabled, false);
  assert.equal(button.getAttribute('aria-busy'), null);
  button.disabled = true;
  done();
  assert.equal(button.disabled, true, 'cleanup is idempotent');
  const previouslyDisabled = control(true, 'false');
  pendingControl(previouslyDisabled)();
  assert.equal(previouslyDisabled.disabled, true);
  assert.equal(previouslyDisabled.getAttribute('aria-busy'), 'false');
  pendingControl(null)();
});

test('inline reveals respect reduced motion, cancel on preference changes, and release listeners', (t) => {
  const motion = new EventTarget();
  motion.matches = false;
  globalThis.window = { matchMedia: () => motion };
  t.after(() => delete globalThis.window);
  const animations = [];
  const element = {
    getBoundingClientRect: () => ({ height: 240 }),
    animate: (frames) => {
      const animation = new EventTarget();
      animation.cancelled = false;
      animation.cancel = () => {
        animation.cancelled = true;
        animation.dispatchEvent(new Event('cancel'));
      };
      animations.push({ animation, frames });
      return animation;
    },
  };
  revealResize(element, 44);
  assert.equal(animations.length, 1);
  assert.equal(animations[0].frames[0].height, '44px');
  assert.equal(animations[0].frames[1].height, '240px');
  revealResize(element, 80);
  assert.equal(animations[0].animation.cancelled, true, 'rapid changes cancel the previous reveal');
  motion.matches = true;
  motion.dispatchEvent(new Event('change'));
  assert.equal(animations[1].animation.cancelled, true);
  revealResize(element, 44);
  assert.equal(animations.length, 2, 'reduced motion applies the new layout immediately');
  motion.matches = false;
  revealResize(element, 240);
  assert.equal(animations.length, 2, 'unchanged sizes do not animate');
  revealResize(element, 44);
  animations[2].animation.dispatchEvent(new Event('finish'));
  motion.matches = true;
  motion.dispatchEvent(new Event('change'));
  assert.equal(
    animations[2].animation.cancelled,
    false,
    'finished reveals release preference listeners',
  );
});

test('restoring open sections does not replay expansion animations', (t) => {
  globalThis.window = {
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  };
  t.after(() => delete globalThis.window);
  const listeners = new Map();
  const root = { addEventListener: (type, callback) => listeners.set(type, callback) };
  let animations = 0;
  const details = {
    open: true,
    height: 44,
    matches: () => true,
    hasAttribute: () => false,
    getBoundingClientRect() {
      return { height: this.height };
    },
    animate() {
      animations++;
      return new EventTarget();
    },
  };
  enableInlineReveals(root);
  listeners.get('toggle')({ target: details });
  assert.equal(animations, 0);
  listeners.get('click')({ target: { closest: () => ({ parentElement: details }) } });
  details.height = 240;
  listeners.get('toggle')({ target: details });
  assert.equal(animations, 1, 'only a user-triggered expansion animates');
  listeners.get('toggle')({ target: details });
  assert.equal(animations, 1);
});
