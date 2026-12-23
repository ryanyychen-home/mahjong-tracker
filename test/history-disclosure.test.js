import { test } from 'node:test';
import assert from 'node:assert/strict';
import { enableHistoryDisclosure } from '../public/history-disclosure.js';

function setup({ open = true, scrollY = 1300, reduced = false } = {}) {
  const frames = new Map(),
    animations = [],
    positions = [];
  let id = 0,
    click;
  const motion = new EventTarget();
  motion.matches = reduced;
  const doc = new EventTarget();
  const win = {
    scrollY,
    innerHeight: 800,
    matchMedia: () => motion,
    getComputedStyle: () => ({}),
    requestAnimationFrame(callback) {
      frames.set(++id, callback);
      return id;
    },
    cancelAnimationFrame(id) {
      frames.delete(id);
    },
    scrollTo(x, y) {
      positions.push(y);
      this.scrollY = y;
    },
  };
  doc.defaultView = win;
  doc.scrollingElement = { scrollHeight: 2400 };
  const root = {
    ownerDocument: doc,
    addEventListener(type, callback) {
      click = callback;
    },
  };
  const details = {
    open,
    isConnected: true,
    style: { height: '', overflow: '' },
    dataset: {},
    getBoundingClientRect() {
      return { height: this.open ? 1000 : 60 };
    },
    animate(keyframes, options) {
      const a = {
        keyframes,
        options,
        cancel() {
          this.cancelled = true;
        },
      };
      animations.push(a);
      return a;
    },
  };
  const summary = {
    parentElement: details,
    expanded: null,
    setAttribute(key, value) {
      this.expanded = value;
    },
    getBoundingClientRect: () => ({ height: 60 }),
  };
  enableHistoryDisclosure(root);
  const toggle = () => click({ target: { closest: () => summary }, preventDefault() {} });
  const frame = (time) => {
    const pending = [...frames.values()];
    frames.clear();
    pending.forEach((callback) => callback(time));
  };
  return { doc, details, summary, toggle, frame, frames, animations, positions, win, motion };
}

test('history scrolls into the shortened page before collapsing so browser clamping cannot jump the viewport', () => {
  const s = setup();
  s.toggle();
  assert.equal(s.summary.expanded, 'false');
  assert.equal(s.details.open, true);
  assert.equal(s.details.style.height, '1000px');
  assert.equal(s.animations.length, 0, 'page height stays fixed during the scroll');
  assert.equal(
    s.details.dataset.historyCollapsing,
    undefined,
    'history remains visible during scroll-back',
  );
  s.frame(0);
  s.frame(80);
  s.frame(160);
  assert.ok(
    s.positions[1] < 1300 && s.positions[1] > 660,
    'return scroll has intermediate positions',
  );
  s.frame(240);
  s.frame(320);
  const distances = s.positions.slice(1).map((position, index) => s.positions[index] - position);
  assert.ok(distances[0] < distances[1], 'scroll accelerates gently at the start');
  assert.ok(distances[3] < distances[2], 'scroll decelerates before stopping');
  assert.equal(s.win.scrollY, 660);
  assert.equal(
    s.details.dataset.historyCollapsing,
    '',
    'content hides only when height collapse starts',
  );
  assert.deepEqual(s.animations[0].keyframes, [{ height: '1000px' }, { height: '60px' }]);
  assert.equal(
    s.animations[0].options.fill,
    'forwards',
    'collapsed height stays painted until native close',
  );
  assert.equal(s.details.open, true);
  s.animations[0].onfinish();
  assert.equal(s.details.open, false);
  assert.equal(s.details.style.height, '');
  assert.equal(s.details.style.overflow, '');
  assert.equal(s.details.dataset.historyCollapsing, undefined);
});

test('history expands and collapses directly when scrolling is unnecessary and rapid reversal cancels the old animation', () => {
  const s = setup({ open: false, scrollY: 100 });
  s.toggle();
  assert.deepEqual(s.animations[0].keyframes, [{ height: '60px' }, { height: '1000px' }]);
  s.toggle();
  assert.equal(s.animations[0].cancelled, true);
  s.animations[0].onfinish();
  assert.equal(
    s.details.open,
    true,
    'stale expansion completion cannot override the closing transition',
  );
  s.animations[1].onfinish();
  assert.equal(s.details.open, false);
  assert.equal(s.frames.size, 0);
});

test('history respects reduced motion and preference changes', () => {
  const reduced = setup({ reduced: true });
  reduced.toggle();
  assert.equal(reduced.details.open, false);
  assert.equal(reduced.animations.length, 0);
  const s = setup();
  s.toggle();
  s.frame(0);
  s.motion.matches = true;
  s.motion.dispatchEvent(new Event('change'));
  assert.equal(s.details.open, false);
  assert.equal(s.frames.size, 0);
});

test('manual scrolling interrupts the automated return and leaves history open', () => {
  const s = setup();
  s.toggle();
  s.frame(0);
  s.doc.dispatchEvent(new Event('wheel'));
  assert.equal(s.details.open, true);
  assert.equal(s.summary.expanded, 'true');
  assert.equal(s.frames.size, 0);
  assert.equal(s.details.style.height, '');
});

test('floating collapse is shown only below an expanded history control and uses the original action', async (t) => {
  const { JSDOM } = await import('jsdom');
  const { enableFloatingHistoryCollapse } = await import('../public/history-disclosure.js');
  const dom = new JSDOM(
    '<details class="session-history" id="earlier-sessions"><summary>Older sessions</summary></details>',
  );
  t.after(() => dom.window.close());
  const doc = dom.window.document,
    win = dom.window,
    frames = new Map();
  let id = 0,
    bottom = 50,
    clicks = 0;
  win.requestAnimationFrame = (callback) => {
    frames.set(++id, callback);
    return id;
  };
  win.cancelAnimationFrame = (id) => frames.delete(id);
  const flush = async () => {
    await Promise.resolve();
    const work = [...frames.values()];
    frames.clear();
    work.forEach((fn) => fn());
  };
  const details = doc.querySelector('details'),
    summary = doc.querySelector('summary');
  summary.getBoundingClientRect = () => ({ bottom });
  summary.onclick = (e) => {
    e.preventDefault();
    clicks++;
  };
  const dispose = enableFloatingHistoryCollapse(doc),
    button = doc.querySelector('.history-collapse-float');
  await flush();
  assert.equal(button.hidden, true);
  details.open = true;
  await flush();
  assert.equal(button.hidden, true);
  bottom = -10;
  win.dispatchEvent(new win.Event('scroll'));
  await flush();
  assert.equal(button.hidden, false);
  button.click();
  assert.equal(clicks, 1);
  summary.setAttribute('aria-expanded', 'false');
  await flush();
  assert.equal(button.hidden, true);
  summary.setAttribute('aria-expanded', 'true');
  await flush();
  assert.equal(button.hidden, false);
  bottom = 10;
  win.dispatchEvent(new win.Event('scroll'));
  await flush();
  assert.equal(button.hidden, true);
  dispose();
  assert.equal(doc.querySelector('.history-collapse-float'), null);
});
