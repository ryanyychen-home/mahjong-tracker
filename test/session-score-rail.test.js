import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { mountSessionScoreRail, mountGameColumnRubberband } from '../public/session-score-rail.js';

test('score rail settles each view at native zero and restores combined columns only for selector motion', (t) => {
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
  assert.equal(rail.dataset.transitioning, 'false');
  assert.equal(listeners.scroll, undefined, 'native scrolling needs no corrective snap-back');
  assert.equal(properties['--rail-summary'], '360px');
  control.toggle(true);
  assert.equal(
    rail.dataset.transitioning,
    'true',
    'restore both column sets during selector motion',
  );
  assert.equal(buttons[1].attributes['aria-pressed'], 'true');
  assert.equal(navigation.hidden, false);
  const frame = [...frames.values()].at(-1);
  frame(performance.now() + 300);
  assert.equal(rail.dataset.transitioning, 'false', 'remove inactive columns after motion ends');
  const target = 360 * 0.64;
  assert.equal(rail.scrollLeft, 0, 'game columns begin at the actual native scroll boundary');
  rail.scrollLeft = 50;
  control.toggle(false);
  assert.equal(rail.scrollLeft, target + 50, 'closing preserves the visible game position');
  control.toggle(true);
  assert.equal(rail.scrollLeft, target + 50, 'reversing mid-slide does not add a second offset');
  [...frames.values()].at(-1)(performance.now() + 300);
  assert.equal(rail.scrollLeft, 0);
  reduced = true;
  control.toggle(false);
  assert.equal(rail.scrollLeft, 0);
  assert.equal(rail.dataset.transitioning, 'false', 'reduced motion never leaves columns unmasked');
  assert.equal(navigation.hidden, true);
  control.toggle(true);
  rail.clientWidth = 800;
  resize();
  assert.equal(rail.scrollLeft, 0);
  assert.equal(properties['--rail-player'], '192px');
  assert.equal(properties['--rail-games'], '800px');
  reduced = false;
  control.toggle(false);
  assert.equal(rail.dataset.transitioning, 'true');
  resize();
  assert.equal(rail.dataset.transitioning, 'false', 'resize cancels motion and restores masking');
  assert.equal(rail.scrollLeft, 0);
  control.toggle(true);
  assert.equal(rail.dataset.transitioning, 'true');
  control.dispose();
  assert.equal(rail.dataset.transitioning, 'false');
  assert.equal(disconnected, true);
  assert.deepEqual(listeners, {});
});

test('only applies a bounded game-column offset at native scroll edges, preserving vertical and interior scrolling', () => {
  const dom = new JSDOM('<div id="rail"></div>'),
    win = dom.window,
    rail = win.document.querySelector('#rail');
  Object.defineProperties(rail, { clientWidth: { value: 300 }, scrollWidth: { value: 600 } });
  let enabled = true;
  const control = mountGameColumnRubberband(
    rail,
    () => enabled,
    () => false,
  );
  const touch = (type, x, y) => {
    const e = new win.Event(type, { cancelable: true });
    Object.defineProperty(e, 'touches', {
      value: type === 'touchend' ? [] : [{ clientX: x, clientY: y }],
    });
    rail.dispatchEvent(e);
    return e;
  };
  touch('touchstart', 100, 100);
  assert.equal(touch('touchmove', 180, 100).defaultPrevented, true);
  const bounce = parseFloat(rail.style.getPropertyValue('--rail-game-bounce'));
  assert.ok(bounce > 0 && bounce < 48);
  touch('touchend');
  assert.equal(parseFloat(rail.style.getPropertyValue('--rail-game-bounce')), 0);
  rail.scrollLeft = 150;
  touch('touchstart', 100, 100);
  assert.equal(touch('touchmove', 180, 100).defaultPrevented, false);
  rail.scrollLeft = 300;
  touch('touchstart', 100, 100);
  assert.equal(touch('touchmove', 20, 100).defaultPrevented, true);
  assert.ok(parseFloat(rail.style.getPropertyValue('--rail-game-bounce')) < 0);
  touch('touchend');
  touch('touchstart', 100, 100);
  assert.equal(touch('touchmove', 105, 180).defaultPrevented, false);
  enabled = false;
  touch('touchstart', 100, 100);
  assert.equal(touch('touchmove', 20, 100).defaultPrevented, false);
  control.dispose();
  assert.equal(parseFloat(rail.style.getPropertyValue('--rail-game-bounce')), 0);
  dom.window.close();
});
