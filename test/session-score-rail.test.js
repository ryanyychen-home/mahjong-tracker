import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mountSessionScoreRail } from '../public/session-score-rail.js';

test('score rail prepositions, switches without replacing identities, bounds gestures and respects reduced motion', (t) => {
  const listeners = {};
  const frames = new Map();
  let nextFrame = 0;
  let reduced = false;
  let resize;
  let disconnected = false;
  const globals = {
    requestAnimationFrame: (callback) => {
      frames.set(++nextFrame, callback);
      return nextFrame;
    },
    cancelAnimationFrame: (id) => frames.delete(id),
    matchMedia: () => ({
      get matches() {
        return reduced;
      },
      addEventListener() {},
      removeEventListener() {},
    }),
    getComputedStyle: () => ({ getPropertyValue: () => '280ms' }),
    ResizeObserver: class {
      constructor(callback) {
        resize = callback;
      }
      observe() {}
      disconnect() {
        disconnected = true;
      }
    },
  };
  for (const [name, value] of Object.entries(globals)) {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    t.after(() =>
      descriptor ? Object.defineProperty(globalThis, name, descriptor) : delete globalThis[name],
    );
  }
  const properties = {};
  const table = {
    querySelectorAll: () => [1, 2, 3, 4],
    style: { setProperty: (name, value) => (properties[name] = value) },
  };
  const rail = {
    clientWidth: 360,
    scrollLeft: 0,
    dataset: { expanded: 'false' },
    querySelector: () => table,
    addEventListener: (name, listener) => (listeners[name] = listener),
    removeEventListener: (name) => delete listeners[name],
  };
  const buttons = ['summary', 'games'].map((mode) => ({
    dataset: { scoresMode: mode },
    attributes: {},
    setAttribute(name, value) {
      this.attributes[name] = value;
    },
  }));
  const picker = { dataset: {}, querySelectorAll: () => buttons };
  const navigation = { hidden: true };
  const section = {
    querySelector: (selector) =>
      selector === '.session-score-rail'
        ? rail
        : selector === '.session-scores-switch'
          ? picker
          : navigation,
  };
  const control = mountSessionScoreRail(section);
  assert.equal(rail.scrollLeft, 0);
  rail.scrollLeft = 100;
  listeners.scroll();
  assert.equal(rail.scrollLeft, 0);
  control.toggle(true);
  assert.equal(buttons[1].attributes['aria-pressed'], 'true');
  assert.equal(navigation.hidden, false);
  const frame = [...frames.values()].at(-1);
  frame(performance.now() + 300);
  const target = 360 * 0.64;
  assert.equal(rail.scrollLeft, target);
  rail.scrollLeft = 0;
  listeners.scroll();
  assert.equal(rail.scrollLeft, target);
  rail.scrollLeft = target + 50;
  listeners.scroll();
  assert.equal(rail.scrollLeft, target + 50);
  reduced = true;
  control.toggle(false);
  assert.equal(rail.scrollLeft, 0);
  assert.equal(navigation.hidden, true);
  control.toggle(true);
  rail.clientWidth = 800;
  resize();
  assert.equal(rail.scrollLeft, 608);
  assert.equal(properties['--rail-player'], '192px');
  control.dispose();
  assert.equal(disconnected, true);
  assert.deepEqual(listeners, {});
});
