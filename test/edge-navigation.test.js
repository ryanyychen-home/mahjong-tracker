import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { enableEdgeNavigationGuard } from '../public/edge-navigation.js';
import { enablePullToRefresh } from '../public/pull-refresh.js';

function fixture({ installed = false, iosStandalone = false } = {}) {
  const dom = new JSDOM(
    '<div data-pull-refresh hidden><span data-pull-label></span></div><a href="/rankings">Rankings</a>',
    { pretendToBeVisual: true },
  );
  const win = dom.window;
  const doc = win.document;
  const display = new win.EventTarget();
  display.matches = installed;
  win.matchMedia = () => display;
  win.navigator.standalone = iosStandalone;
  win.visualViewport = { scale: 1 };
  let width = 390;
  Object.defineProperty(doc.documentElement, 'clientWidth', { get: () => width });
  const registrations = [];
  const add = doc.addEventListener.bind(doc);
  doc.addEventListener = (name, listener, options) => {
    registrations.push({ name, options });
    return add(name, listener, options);
  };
  const dispose = enableEdgeNavigationGuard(doc, win);
  const touch = (x, { name = 'touchstart', count = 1, cancelable = true, y = 50 } = {}) => {
    const event = new win.Event(name, { bubbles: true, cancelable });
    const touches = Array.from({ length: count }, (_, identifier) => ({
      identifier,
      clientX: x,
      clientY: y,
    }));
    Object.defineProperties(event, {
      touches: { value: touches },
      changedTouches: { value: touches },
    });
    doc.body.dispatchEvent(event);
    return event.defaultPrevented;
  };
  return {
    doc,
    win,
    touch,
    registrations,
    dispose,
    width: (value) => (width = value),
    installed(value) {
      display.matches = value;
      display.dispatchEvent(new win.Event('change'));
    },
    close: () => dom.window.close(),
  };
}

test('browser mode installs no touch guard; standalone and iOS legacy standalone guard both edges', () => {
  for (const options of [{}, { installed: true }, { iosStandalone: true }]) {
    const f = fixture(options);
    const installed = !!(options.installed || options.iosStandalone);
    assert.equal(f.touch(0), installed);
    assert.equal(f.touch(16), installed);
    assert.equal(f.touch(374), installed);
    assert.equal(f.touch(390), installed);
    assert.equal(f.touch(17), false);
    assert.equal(f.touch(373), false);
    assert.equal(f.touch(195), false);
    const listener = f.registrations.find(({ name }) => name === 'touchstart');
    assert.equal(!!listener, installed);
    if (listener) assert.deepEqual(listener.options, { capture: true, passive: false });
    f.dispose();
    f.close();
  }
});

test('display-mode changes and cleanup attach and remove the guard without leaving browser restrictions', () => {
  const f = fixture();
  f.installed(true);
  assert.equal(f.touch(5), true);
  f.installed(false);
  assert.equal(f.touch(5), false);
  f.installed(true);
  f.dispose();
  assert.equal(f.touch(5), false);
  f.installed(false);
  f.installed(true);
  assert.equal(f.touch(5), false);
  f.close();
});

test('the guard follows the current viewport width and preserves pinch and noncancelable gestures', () => {
  const f = fixture({ installed: true });
  f.width(844);
  assert.equal(f.touch(389), false);
  assert.equal(f.touch(840), true);
  assert.equal(f.touch(840, { count: 2 }), false);
  assert.equal(f.touch(840, { cancelable: false }), false);
  assert.equal(f.touch(840, { count: 0 }), false);
  f.win.visualViewport.scale = 2;
  assert.equal(f.touch(840), false);
  f.dispose();
  f.close();
});

test('interior taps and horizontal movement are untouched and edge cancellation does not stop propagation', () => {
  const f = fixture({ installed: true });
  let starts = 0;
  f.doc.body.addEventListener('touchstart', () => starts++);
  assert.equal(f.touch(4), true);
  assert.equal(f.touch(100), false);
  assert.equal(starts, 2);
  assert.equal(f.touch(4, { name: 'touchmove' }), false);
  const click = new f.win.MouseEvent('click', { bubbles: true, cancelable: true });
  f.doc.body.dispatchEvent(click);
  assert.equal(click.defaultPrevented, false);
  f.dispose();
  f.close();
});

test('edge starts cannot trigger custom pull-to-refresh; interior pulls still refresh', async () => {
  const f = fixture({ installed: true });
  let refreshed = 0;
  // Match the app: pull-to-refresh is registered first, then the edge guard
  // still runs first because it is a capture listener.
  f.dispose();
  const originalController = globalThis.AbortController;
  globalThis.AbortController = f.win.AbortController;
  let disposePull;
  try {
    disposePull = enablePullToRefresh(f.doc, f.win, () => refreshed++);
  } finally {
    globalThis.AbortController = originalController;
  }
  const disposeGuard = enableEdgeNavigationGuard(f.doc, f.win);
  for (const x of [4, 386, 100]) {
    f.touch(x);
    f.touch(x, { name: 'touchmove', y: 170 });
    f.touch(x, { name: 'touchend', count: 0, y: 170 });
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(refreshed, x === 100 ? 1 : 0);
  }
  disposeGuard();
  disposePull();
  f.close();
});
