import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { enableTabIndicators } from '../public/tab-indicators.js';
async function fixture(className = 'ranking-tabs', attribute = 'aria-selected') {
  const markup = (selected = 0) =>
    `<div class="${className}" aria-label="View"><button ${attribute}="${selected === 0}" data-x="4" data-w="80">First</button><button ${attribute}="${selected === 1}" data-x="88" data-w="120">Second</button></div>`;
  const dom = new JSDOM(`<body>${markup()}</body>`, { pretendToBeVisual: true });
  const win = dom.window,
    doc = win.document,
    frames = new Map(),
    animations = [];
  let next = 0,
    resizeCallback;
  const motionListeners = new Set();
  const motion = {
    matches: false,
    addEventListener: (_, fn) => motionListeners.add(fn),
    removeEventListener: (_, fn) => motionListeners.delete(fn),
  };
  win.matchMedia = () => motion;
  win.requestAnimationFrame = (fn) => {
    frames.set(++next, fn);
    return next;
  };
  win.cancelAnimationFrame = (id) => frames.delete(id);
  win.ResizeObserver = class {
    constructor(fn) {
      resizeCallback = fn;
    }
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  win.HTMLElement.prototype.getClientRects = function () {
    return this.hidden ? [] : [this.getBoundingClientRect()];
  };
  win.HTMLElement.prototype.getBoundingClientRect = function () {
    if (this.tagName === 'BUTTON')
      return {
        left: 20 + Number(this.dataset.x),
        top: 44,
        width: Number(this.dataset.w),
        height: 36,
      };
    if (this.classList.contains('tab-selection-indicator'))
      return {
        left: 20 + parseFloat(this.style.left),
        top: 40 + parseFloat(this.style.top),
        width: parseFloat(this.style.width),
        height: parseFloat(this.style.height),
      };
    return { left: 20, top: 40, width: 220, height: 44 };
  };
  win.HTMLElement.prototype.animate = function (keyframes, options) {
    const result = {
      cancelled: false,
      cancel() {
        this.cancelled = true;
      },
    };
    animations.push({ element: this, keyframes, options, result });
    return result;
  };
  const flush = async () => {
    for (let i = 0; i < 3; i++) {
      await Promise.resolve();
      const queued = [...frames.values()];
      frames.clear();
      queued.forEach((fn) => fn());
    }
  };
  const dispose = enableTabIndicators(doc);
  await flush();
  const choose = (index, { keyboard = false, replace = false } = {}) => {
    const buttons = doc.querySelectorAll('button');
    buttons[index].dispatchEvent(
      keyboard
        ? new win.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })
        : new win.MouseEvent('pointerdown', { bubbles: true }),
    );
    if (replace) doc.body.innerHTML = markup(index);
    else buttons.forEach((button, i) => button.setAttribute(attribute, String(i === index)));
  };
  return {
    doc,
    win,
    animations,
    flush,
    choose,
    resize: () => resizeCallback(),
    motion,
    reduce: () => {
      motion.matches = true;
      motionListeners.forEach((fn) => fn());
    },
    close() {
      dispose();
      dom.window.close();
    },
    dispose,
  };
}
test('tab groups slide between unequal widths for in-place selection and whole-group replacement', async () => {
  for (const [className, attribute] of [
    ['ranking-tabs', 'aria-selected'],
    ['ranking-tabs companion-tabs', 'aria-pressed'],
    ['app-icon-options', 'aria-pressed'],
    ['chart-range-presets', 'aria-pressed'],
  ]) {
    const f = await fixture(className, attribute);
    assert.equal(f.animations.length, 0, 'initial display does not animate');
    f.choose(1);
    await f.flush();
    assert.equal(f.animations.length, 1, className);
    assert.match(f.animations[0].keyframes[0].transform, /translate\(-84px, 0px\) scale\(0\.666/);
    assert.equal(f.animations[0].options.duration, 220);
    assert.equal(f.doc.querySelector('.tab-selection-indicator').style.width, '120px');
    f.choose(0, { keyboard: true, replace: true });
    await f.flush();
    assert.equal(f.animations.length, 2, 'keyboard selection survives a replaced group');
    assert.equal(f.doc.querySelectorAll('.tab-selection-indicator').length, 1);
    assert.equal(
      f.doc.querySelector('.tab-selection-indicator').getAttribute('aria-hidden'),
      'true',
    );
    f.close();
  }
});
test('resizing and automatic changes snap into place; reduced motion cancels a running slide', async () => {
  const f = await fixture();
  f.resize();
  await f.flush();
  assert.equal(f.animations.length, 0);
  const buttons = f.doc.querySelectorAll('button');
  buttons[0].setAttribute('aria-selected', 'false');
  buttons[1].setAttribute('aria-selected', 'true');
  await f.flush();
  assert.equal(f.animations.length, 0, 'automatic refresh does not replay animation');
  f.choose(0);
  await f.flush();
  assert.equal(f.animations.length, 1);
  f.reduce();
  await f.flush();
  assert.equal(f.animations[0].result.cancelled, true);
  f.choose(1);
  await f.flush();
  assert.equal(f.animations.length, 1, 'reduced motion has no slide');
  f.dispose();
  assert.equal(f.doc.querySelector('.tab-selection-indicator'), null);
  assert.equal(f.doc.querySelector('.has-sliding-indicator'), null);
  f.win.close();
});
