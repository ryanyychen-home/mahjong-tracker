import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { mountGameColumnRubberband } from '../public/table-rubberband.js';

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
