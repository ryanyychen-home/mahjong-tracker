import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { enablePullToRefresh, PULL_REFRESH_THRESHOLD } from '../public/pull-refresh.js';

function fixture(refresh) {
  const classes = new Set(),
    values = new Map(),
    listeners = new Map();
  let queuedFrame;
  const root = {
    classList: {
      add: (...names) => names.forEach((n) => classes.add(n)),
      remove: (...names) => names.forEach((n) => classes.delete(n)),
    },
    style: { setProperty: (k, v) => values.set(k, v), removeProperty: (k) => values.delete(k) },
  };
  const label = { textContent: '' };
  const indicator = {
    hidden: true,
    style: { setProperty() {} },
    classList: { toggle() {}, remove() {} },
    querySelector: () => label,
  };
  const body = {},
    target = { closest: () => null, parentElement: body };
  const doc = {
    documentElement: root,
    body,
    scrollingElement: { scrollTop: 0 },
    hidden: false,
    modal: false,
    dirty: false,
    querySelectorAll: () => (doc.dirty ? [{ closest: () => null }] : []),
    querySelector: (s) => (s === '[data-pull-refresh]' ? indicator : doc.modal),
    addEventListener: (name, fn, options) => {
      listeners.set(name, fn);
      options.signal.addEventListener('abort', () => listeners.delete(name));
    },
  };
  const win = {
    requestAnimationFrame(callback) {
      assert.equal(queuedFrame, undefined, 'only one frame should be queued');
      queuedFrame = callback;
      return 1;
    },
    cancelAnimationFrame() {
      queuedFrame = undefined;
    },
    scrollY: 0,
    visualViewport: { scale: 1 },
    getComputedStyle: (el) => el.computed || { overflowX: 'visible', overflowY: 'visible' },
  };
  let calls = 0;
  const errors = [];
  const dispose = enablePullToRefresh(
    doc,
    win,
    () => {
      calls++;
      return refresh?.();
    },
    (e) => errors.push(e),
  );
  const touch = (y, x = 0, id = 1) => ({ identifier: id, clientX: x, clientY: y });
  const event = (name, y, options = {}) => {
    const e = {
      target,
      cancelable: true,
      touches: name === 'touchend' ? [] : [touch(y)],
      changedTouches: [touch(y)],
      prevented: false,
      preventDefault() {
        this.prevented = true;
      },
      stopImmediatePropagation() {},
      ...options,
    };
    listeners.get(name)?.(e);
    return e;
  };
  const flush = () => new Promise((resolve) => setImmediate(resolve));
  const draw = () => {
    const callback = queuedFrame;
    queuedFrame = undefined;
    callback?.();
  };
  return {
    classes,
    values,
    draw,
    indicator,
    label,
    doc,
    win,
    target,
    event,
    touch,
    flush,
    dispose,
    errors,
    calls: () => calls,
  };
}

test('refresh triggers once only on release past the threshold and pulling back cancels it', async () => {
  let release;
  const f = fixture(
    () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  );
  f.event('touchstart', 100);
  assert.equal(f.event('touchmove', 150).prevented, true);
  f.draw();
  assert.equal(f.indicator.style.opacity, '1');
  f.event('touchend', 150);
  await f.flush();
  assert.equal(f.calls(), 0);
  f.event('touchstart', 100);
  f.event('touchmove', 100 + PULL_REFRESH_THRESHOLD);
  f.draw();
  assert.equal(f.label.textContent, '放開以重新整理');
  assert.equal(f.calls(), 0);
  f.event('touchend', 100 + PULL_REFRESH_THRESHOLD);
  await f.flush();
  assert.equal(f.calls(), 1);
  f.event('touchstart', 0);
  f.event('touchmove', 200);
  f.event('touchend', 200);
  assert.equal(f.calls(), 1);
  release();
  await f.flush();
  f.event('touchstart', 0);
  f.event('touchmove', 130);
  f.event('touchmove', 30);
  f.event('touchend', 30);
  await f.flush();
  assert.equal(f.calls(), 1);
  f.dispose();
});

test('ordinary scrolling, horizontal swipes, multiple fingers, dialogs and nested regions never refresh', async () => {
  const f = fixture();
  const pull = () => {
    f.event('touchstart', 0);
    const move = f.event('touchmove', 150);
    f.event('touchend', 150);
    return move;
  };
  f.win.scrollY = 25;
  assert.equal(pull().prevented, false);
  f.win.scrollY = 0;
  f.doc.modal = true;
  assert.equal(pull().prevented, false);
  f.doc.modal = false;
  f.doc.dirty = true;
  assert.equal(pull().prevented, false);
  f.doc.dirty = false;
  f.win.visualViewport.scale = 2;
  assert.equal(pull().prevented, false);
  f.win.visualViewport.scale = 1;
  f.target.closest = () => ({});
  assert.equal(pull().prevented, false);
  f.target.closest = () => null;
  Object.assign(f.target, {
    computed: { overflowY: 'auto' },
    scrollHeight: 200,
    clientHeight: 100,
  });
  assert.equal(pull().prevented, false);
  f.target.computed = { overflowY: 'visible' };
  f.event('touchstart', 0);
  assert.equal(
    f.event('touchmove', 150, { touches: [f.touch(150), f.touch(150, 20, 2)] }).prevented,
    false,
  );
  f.event('touchend', 150);
  f.event('touchstart', 0);
  assert.equal(f.event('touchmove', 10, { touches: [f.touch(10, 70)] }).prevented, false);
  f.event('touchend', 150);
  f.event('touchstart', 0);
  f.event('touchmove', 150);
  f.event('touchcancel', 150);
  f.event('touchend', 150);
  await f.flush();
  assert.equal(f.calls(), 0);
  f.dispose();
});

test('pull movement batches frames and adds resistance without moving farther while refreshing', async () => {
  const f = fixture();
  f.event('touchstart', 0);
  f.event('touchmove', 30);
  f.event('touchmove', 60);
  assert.equal(f.indicator.hidden, true);
  f.draw();
  const shortOffset = parseFloat(f.values.get('--pull-offset'));
  f.event('touchmove', 120);
  f.draw();
  const longOffset = parseFloat(f.values.get('--pull-offset'));
  assert.ok(longOffset > shortOffset && longOffset < shortOffset * 2);
  f.event('touchend', 120);
  assert.ok(parseFloat(f.values.get('--pull-offset')) < longOffset);
  assert.equal(f.label.textContent, '正在重新整理…');
  assert.equal(f.event('click', 120, { detail: 0 }).prevented, false);
  await f.flush();
  assert.equal(f.calls(), 1);
  f.dispose();
});

test('errors recover and listener cleanup prevents future gesture handling', async () => {
  const f = fixture(() => Promise.reject(new Error('offline')));
  f.event('touchstart', 0);
  f.event('touchmove', 100);
  f.event('touchend', 100);
  await f.flush();
  assert.equal(f.errors[0].message, 'offline');
  f.dispose();
  assert.equal(f.indicator.hidden, true);
  assert.equal(f.classes.size, 0);
  f.event('touchstart', 0);
  f.event('touchmove', 100);
  f.event('touchend', 100);
  await f.flush();
  assert.equal(f.calls(), 1);
});

test('pulls can start on cards and profile controls without stealing taps', async () => {
  const dom = new JSDOM(
    `<article class="session-card"><h3><a href="/sessions/one"><span>Session</span></a></h3><button>Join</button></article><article class="history-card"><a href="/sessions/two">History</a><button class="session-status-action">Settled</button></article><main id="app"><section class="compact-profile"><button data-edit-personal-profile><svg><path/></svg></button></section><a class="player-link" href="/players/one">Player</a><details><summary><span>Companions</span></summary></details><section data-quote-viewport><a href="/sessions/quote">Quote</a></section></main>`,
  );
  for (const target of dom.window.document.querySelectorAll(
    'a span, .session-card button, .history-card a, .history-card button, #app button path, #app .player-link, #app summary span, [data-quote-viewport] a',
  )) {
    const f = fixture();
    f.event('touchstart', 0, { target });
    f.event('touchend', 0, { target });
    assert.equal(f.event('click', 0, { target, detail: 1 }).prevented, false);
    assert.equal(f.calls(), 0);
    f.event('touchstart', 0, { target });
    assert.equal(f.event('touchmove', 120, { target }).prevented, true);
    f.draw();
    assert.equal(f.label.textContent, '放開以重新整理');
    f.event('touchend', 120, { target });
    await f.flush();
    assert.equal(f.calls(), 1);
    assert.equal(
      f.event('click', 120, { target, detail: 1 }).prevented,
      true,
      'the pull must not navigate, open an editor or toggle a disclosure',
    );
    f.event('touchstart', 0, { target });
    f.event('touchend', 0, { target });
    assert.equal(
      f.event('click', 0, { target, detail: 1 }).prevented,
      false,
      'a new deliberate tap remains usable',
    );
    f.dispose();
  }
});

test('content pulls preserve horizontal gestures, form controls and nested scrolling', async () => {
  const dom = new JSDOM(
    `<main id="app"><article class="history-card"><a href="/sessions/one">Session</a><form><input value="score"><button>Save</button></form><div class="scroll"><span>Scrollable content</span></div><textarea></textarea><select><option>One</option></select><div contenteditable="true">Name</div></article></main><a class="outside" href="/rankings">Rankings</a><summary class="outside">Navigation</summary>`,
  );
  const doc = dom.window.document;
  const f = fixture();
  const link = doc.querySelector('.history-card a');
  f.event('touchstart', 0, { target: link });
  assert.equal(
    f.event('touchmove', 10, { target: link, touches: [f.touch(10, 90)] }).prevented,
    false,
  );
  f.event('touchend', 140, { target: link });
  const scroller = doc.querySelector('.scroll');
  scroller.computed = { overflowY: 'auto' };
  Object.defineProperties(scroller, { scrollHeight: { value: 200 }, clientHeight: { value: 100 } });
  for (const target of [
    doc.querySelector('input'),
    doc.querySelector('form button'),
    doc.querySelector('textarea'),
    doc.querySelector('select'),
    doc.querySelector('[contenteditable]'),
    doc.querySelector('.scroll span'),
    ...doc.querySelectorAll('.outside'),
  ]) {
    f.event('touchstart', 0, { target });
    assert.equal(f.event('touchmove', 120, { target }).prevented, false);
    f.event('touchend', 120, { target });
  }
  await f.flush();
  assert.equal(f.calls(), 0);
  f.dispose();
});

test('pull-to-refresh leaves edge-originating native history gestures unclaimed', async () => {
  const f = fixture();
  f.win.innerWidth = 390;
  for (const x of [2, 388]) {
    f.event('touchstart', 0, { touches: [f.touch(0, x)] });
    assert.equal(f.event('touchmove', 140, { touches: [f.touch(140, x)] }).prevented, false);
    f.event('touchend', 140, { changedTouches: [f.touch(140, x)] });
  }
  await f.flush();
  assert.equal(f.calls(), 0);
  f.event('touchstart', 0, { touches: [f.touch(0, 195)] });
  assert.equal(f.event('touchmove', 140, { touches: [f.touch(140, 195)] }).prevented, true);
  f.event('touchend', 140, { changedTouches: [f.touch(140, 195)] });
  await f.flush();
  assert.equal(f.calls(), 1);
  f.dispose();
});
