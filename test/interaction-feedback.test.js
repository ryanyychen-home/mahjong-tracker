import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  pendingControl,
  revealResize,
  enableInlineReveals,
  enableCollapsible,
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
  globalThis.window = { matchMedia: () => motion, getComputedStyle: () => ({}) };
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

test('inline details stay open while closing, reverse smoothly and respect reduced motion', (t) => {
  const motion = new EventTarget();
  motion.matches = false;
  globalThis.window = { matchMedia: () => motion, getComputedStyle: () => ({}) };
  t.after(() => delete globalThis.window);
  let click;
  const root = {
    addEventListener: (type, callback) => {
      if (type === 'click') click = callback;
    },
  };
  const animations = [];
  const details = {
    open: false,
    style: { overflow: '' },
    matches: () => true,
    hasAttribute: () => false,
    getBoundingClientRect() {
      return { height: this.open ? 240 : 44 };
    },
    animate(frames) {
      const animation = {
        frames,
        cancel() {
          this.cancelled = true;
        },
      };
      animations.push(animation);
      return animation;
    },
  };
  const summary = {
    parentElement: details,
    setAttribute() {},
    getBoundingClientRect: () => ({ height: 44 }),
  };
  const event = { target: { closest: () => summary }, preventDefault() {} };
  enableInlineReveals(root);
  assert.equal(animations.length, 0, 'restored sections do not animate');
  click(event);
  assert.deepEqual(animations[0].frames, [{ height: '44px' }, { height: '240px' }]);
  animations[0].onfinish();
  assert.equal(details.open, true);
  click(event);
  assert.equal(details.open, true, 'content remains painted while closing');
  assert.deepEqual(animations[1].frames, [{ height: '240px' }, { height: '44px' }]);
  click(event);
  assert.equal(animations[1].cancelled, true);
  animations[1].onfinish();
  assert.equal(details.open, true, 'stale completion cannot close a reopened section');
  animations[2].onfinish();
  click(event);
  animations[3].onfinish();
  assert.equal(details.open, false);
  assert.equal(details.style.overflow, '');
  motion.matches = true;
  click(event);
  assert.equal(details.open, true);
  assert.equal(animations.length, 4, 'reduced motion skips animation');
});

test('collapsible content masks both directions, reverses from its current height and respects reduced motion', () => {
  const motion = new EventTarget();
  motion.matches = false;
  const animations = [];
  const attributes = {};
  const button = {
    setAttribute: (key, value) => {
      attributes[key] = value;
    },
  };
  let height = 0;
  const content = {
    hidden: true,
    style: { overflow: '' },
    scrollHeight: 320,
    ownerDocument: { defaultView: { matchMedia: () => motion } },
    getBoundingClientRect: () => ({ height }),
    animate: (frames, options) => {
      const animation = {
        frames,
        options,
        cancelled: false,
        cancel() {
          this.cancelled = true;
        },
      };
      animations.push(animation);
      return animation;
    },
  };
  const dispose = enableCollapsible(button, content);
  button.onclick();
  assert.equal(attributes['aria-expanded'], 'true');
  assert.equal(content.hidden, false);
  assert.equal(content.inert, false);
  assert.equal(content.style.overflow, 'hidden');
  assert.equal(animations[0].frames[0].height, '0px');
  assert.equal(animations[0].frames[1].height, '320px');
  height = 110;
  button.onclick();
  assert.equal(animations[0].cancelled, true);
  assert.equal(animations[1].frames[0].height, '110px');
  assert.equal(animations[1].frames[1].height, '0px');
  assert.equal(
    animations[1].options.fill,
    'forwards',
    'content cannot flash back before hidden is applied',
  );
  assert.equal(content.hidden, false, 'content stays painted until the collapse finishes');
  assert.equal(content.inert, true);
  animations[0].onfinish();
  assert.equal(content.hidden, false, 'an old completion cannot hide a newer transition');
  animations[1].onfinish();
  assert.equal(content.hidden, true);
  assert.equal(content.style.overflow, '');
  motion.matches = true;
  button.onclick();
  assert.equal(content.hidden, false);
  assert.equal(animations.length, 2, 'reduced motion snaps open');
  motion.matches = false;
  height = 320;
  button.onclick();
  assert.equal(animations.length, 3);
  motion.matches = true;
  motion.dispatchEvent(new Event('change'));
  assert.equal(content.hidden, true);
  assert.equal(animations[2].cancelled, true);
  dispose();
  assert.equal(button.onclick, null);
});
