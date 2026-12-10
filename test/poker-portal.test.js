import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createDoubleTapDetector,
  enablePokerPortal,
  POKER_URL,
  PORTAL_DURATION_MS,
  REDUCED_MOTION_DURATION_MS,
} from '../public/poker-portal.js';

test('double taps accept the boundary, expire, reset, and do not repeat on a third tap', () => {
  const detector = createDoubleTapDetector();
  assert.equal(detector.tap(0), false);
  assert.equal(detector.tap(350), true);
  assert.equal(detector.tap(400), false);
  assert.equal(detector.tap(751), false);
  assert.equal(detector.tap(800), true);
  detector.tap(900);
  detector.reset();
  assert.equal(detector.tap(950), false);
});

function fixture(reduced = false) {
  const events = new Map(),
    pageEvents = new Map(),
    timers = new Map();
  const overlays = [],
    links = [],
    destinations = [];
  let now = 0,
    focused = false;
  const trigger = {
    addEventListener: (name, fn) => events.set(name, fn),
    focus: () => {
      focused = true;
    },
  };
  const doc = {
    querySelector: (selector) => (selector === '[data-poker-portal]' ? trigger : links[0]),
    head: { append: (link) => links.push(link) },
    body: { append: (overlay) => overlays.push(overlay) },
    createElement: () => ({
      dataset: {},
      style: { setProperty() {} },
      setAttribute() {},
      addEventListener() {},
      showModal() {
        this.open = true;
      },
      remove() {
        overlays.splice(overlays.indexOf(this), 1);
      },
    }),
  };
  const win = {
    performance: { now: () => now },
    navigator: {},
    matchMedia: () => ({ matches: reduced }),
    location: { assign: (url) => destinations.push(url) },
    setTimeout: (fn, ms) => {
      timers.set(fn, ms);
      return fn;
    },
    clearTimeout: (id) => timers.delete(id),
    addEventListener: (name, fn) => pageEvents.set(name, fn),
  };
  enablePokerPortal(doc, win);
  return {
    overlays,
    links,
    destinations,
    timers,
    get focused() {
      return focused;
    },
    tap(time) {
      now = time;
      events.get('click')();
    },
    restore() {
      pageEvents.get('pageshow')({ persisted: true });
    },
  };
}

for (const reduced of [false, true]) {
  test(`portal waits for two taps and finishes before navigating (reduced motion: ${reduced})`, () => {
    const f = fixture(reduced);
    f.tap(0);
    assert.equal(f.overlays.length, 0);
    f.tap(200);
    assert.equal(f.overlays.length, 1);
    assert.equal(f.overlays[0].open, true);
    assert.match(f.overlays[0].innerHTML, /poker-logo.svg/);
    assert.equal(f.overlays[0].innerHTML.includes('php-fly'), !reduced);
    f.tap(250);
    f.tap(300);
    assert.equal(f.overlays.length, 1);
    assert.deepEqual(f.destinations, []);
    const [[navigate, duration]] = f.timers;
    assert.equal(duration, reduced ? REDUCED_MOTION_DURATION_MS : PORTAL_DURATION_MS);
    navigate();
    assert.deepEqual(f.destinations, [POKER_URL]);
    f.restore();
    assert.equal(f.overlays.length, 0);
    assert.equal(f.timers.size, 0);
    assert.equal(f.focused, true);
    f.tap(400);
    assert.equal(f.overlays.length, 0);
    f.tap(500);
    assert.equal(f.overlays.length, 1);
    assert.equal(f.links.length, 1);
  });
}
