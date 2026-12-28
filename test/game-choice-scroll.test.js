import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import {
  gameChoiceGeometry,
  gameChoiceScrollTarget,
  mountGameChoiceScroll,
} from '../public/game-choice-scroll.js';

test('arrows advance four from the first fully visible choice and retain peeks on both edges', () => {
  for (const width of [244, 344, 800]) {
    const g = gameChoiceGeometry(width, 20);
    assert.ok(4 * g.stride < width, 'the fifth choice is partly visible initially');
    const next = gameChoiceScrollTarget(0, 1, g);
    assert.equal(4 * g.stride - next, 18, 'the fifth choice is the first full choice');
    assert.equal(3 * g.stride + g.chip - next, 10, 'the fourth choice peeks in on the left');
    assert.equal(width - (8 * g.stride - next), 18, 'the ninth choice peeks in on the right');
    const manual = g.stride * 2.4;
    assert.equal(gameChoiceScrollTarget(manual, 1, g), 7 * g.stride - g.peek);
    assert.equal(gameChoiceScrollTarget(9.4 * g.stride, -1, g), 6 * g.stride - g.peek);
    assert.equal(gameChoiceScrollTarget(next, -1, g), 0);
    assert.equal(gameChoiceScrollTarget(g.max, 1, g), g.max);
  }
});

test('scroll controller animates native scrolling, handles manual position, and bounds long-session DOM', () => {
  const dom = new JSDOM(
    `<fieldset data-game-count="1000000" data-game-first="0"><button data-game-scroll="-1"></button><button data-game-scroll="1"></button><div data-game-viewport><div data-game-track></div></div></fieldset>`,
  );
  const win = dom.window,
    fieldset = win.document.querySelector('fieldset'),
    viewport = fieldset.querySelector('[data-game-viewport]');
  let width = 344,
    resize,
    reduced = false,
    disconnected = false;
  const frames = new Map();
  let serial = 0;
  win.requestAnimationFrame = (fn) => {
    frames.set(++serial, fn);
    return serial;
  };
  win.cancelAnimationFrame = (id) => frames.delete(id);
  win.ResizeObserver = class {
    constructor(fn) {
      resize = fn;
    }
    observe() {}
    disconnect() {
      disconnected = true;
    }
  };
  win.matchMedia = () => ({ matches: reduced });
  Object.defineProperty(viewport, 'clientWidth', { get: () => width });
  let requested;
  viewport.scrollTo = (options) => {
    requested = options;
    viewport.scrollLeft = options.left;
    viewport.dispatchEvent(new win.Event('scroll'));
  };
  const draw = () => {
    const pending = [...frames.values()];
    frames.clear();
    for (const fn of pending) fn();
  };
  const control = mountGameChoiceScroll(
    fieldset,
    (_, start, count) =>
      Array.from(
        { length: count },
        (_, i) =>
          `<label data-game-index="${start + i}"><input data-game-choice value="${start + i + 1}"></label>`,
      ).join(''),
    win,
  );
  const g = gameChoiceGeometry(width, 1000000);
  assert.ok(fieldset.querySelectorAll('[data-game-index]').length <= 14);
  assert.equal(parseFloat(fieldset.querySelector('[data-game-track]').style.width), 8000000);
  viewport.scrollLeft = (2.4 * g.stride) / g.scale;
  control.scroll(1);
  assert.equal(requested.behavior, 'smooth');
  assert.equal(requested.left, gameChoiceScrollTarget(2.4 * g.stride, 1, g) / g.scale);
  draw();
  viewport.scrollLeft = g.max / 2 / g.scale;
  viewport.dispatchEvent(new win.Event('scroll'));
  draw();
  assert.ok(fieldset.querySelectorAll('[data-game-index]').length <= 14);
  assert.ok(Number(fieldset.querySelector('[data-game-index]').dataset.gameIndex) > 400000);
  reduced = true;
  control.scroll(-1);
  assert.equal(requested.behavior, 'instant');
  width = 402;
  resize();
  assert.ok(viewport.scrollLeft >= 0);
  control.dispose();
  assert.equal(disconnected, true);
  assert.equal(frames.size, 0);
  dom.window.close();
});
