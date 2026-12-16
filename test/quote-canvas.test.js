import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  initialQuoteView,
  constrainQuoteView,
  zoomQuoteView,
  enableQuoteCanvas,
  circularQuoteLayout,
} from '../public/quote-canvas.js';

test('circular packing keeps all quotes inside a balanced cluster with only slight edge overlaps', () => {
  const boxes = Array.from({ length: 24 }, (_, i) => ({
    width: 120 + (i % 5) * 80,
    height: 50 + (i % 3) * 12,
  }));
  const layout = circularQuoteLayout(boxes);
  assert.equal(layout.positions.length, boxes.length);
  assert.ok(layout.width / layout.height > 0.6 && layout.width / layout.height < 1.7);
  for (const [index, position] of layout.positions.entries()) {
    const box = boxes[index];
    assert.ok(position.x - box.width / 2 >= 39.99);
    assert.ok(position.y - box.height / 2 >= 39.99);
    assert.ok(position.x + box.width / 2 <= layout.width - 39.99);
    assert.ok(position.y + box.height / 2 <= layout.height - 39.99);
    for (let other = 0; other < index; other++) {
      const xOverlap =
        (box.width + boxes[other].width) / 2 - Math.abs(position.x - layout.positions[other].x);
      const yOverlap =
        (box.height + boxes[other].height) / 2 - Math.abs(position.y - layout.positions[other].y);
      assert.ok(xOverlap <= 6.00001 || yOverlap <= 6.00001);
    }
  }
  assert.deepEqual(circularQuoteLayout(boxes), layout);
});

test('quote canvas starts centered at 65 percent, anchors zoom and constrains panning', () => {
  const viewport = { width: 400, height: 320 },
    board = { width: 1200, height: 800 };
  const view = initialQuoteView(viewport, board);
  assert.equal(view.scale, 0.65);
  assert.ok(view.scale > Math.min(viewport.width / board.width, viewport.height / board.height));
  assert.ok(Math.abs(view.x + (board.width * view.scale) / 2 - viewport.width / 2) < 1e-8);
  assert.ok(Math.abs(view.y + (board.height * view.scale) / 2 - viewport.height / 2) < 1e-8);
  const anchor = { x: 123, y: 234 },
    zoomed = zoomQuoteView(view, view.scale * 1.5, anchor);
  assert.ok(
    Math.abs((anchor.x - view.x) / view.scale - (anchor.x - zoomed.x) / zoomed.scale) < 1e-8,
  );
  assert.ok(
    Math.abs((anchor.y - view.y) / view.scale - (anchor.y - zoomed.y) / zoomed.scale) < 1e-8,
  );
  const bounded = constrainQuoteView({ scale: 99, x: 9999, y: -9999 }, viewport, board);
  assert.equal(bounded.scale, 2.5);
  assert.equal(bounded.x, 24);
  assert.equal(bounded.y, viewport.height - board.height * bounded.scale - 24);
  assert.equal(zoomQuoteView(view, 0, anchor).scale, 0.15);
});

test('wide quote canvases start centered at 90 percent while phones retain 65 percent', () => {
  const board = { width: 1800, height: 1000 };
  for (const [width, scale] of [
    [390, 0.65],
    [1000, 0.9],
  ]) {
    const viewport = { width, height: 420 };
    const view = initialQuoteView(viewport, board);
    assert.equal(view.scale, scale);
    assert.ok(Math.abs(view.x + (board.width * scale) / 2 - width / 2) < 1e-8);
    assert.ok(Math.abs(view.y + (board.height * scale) / 2 - viewport.height / 2) < 1e-8);
  }
});

test('one-finger swipes remain native; two-finger touch pans and pinches, and controls reset the view', (t) => {
  class Element extends EventTarget {
    style = { setProperty() {} };
    dataset = { quoteWidth: '1200' };
    textContent = '';
    disabled = false;
    clientWidth = 400;
    clientHeight = 320;
    offsetWidth = 1200;
    offsetHeight = 800;
    classList = { add() {}, remove() {} };
    closest() {
      return null;
    }
    getBoundingClientRect() {
      return { left: 0, top: 0 };
    }
  }
  const viewport = new Element(),
    board = new Element(),
    label = new Element(),
    minus = new Element(),
    plus = new Element(),
    reset = new Element();
  const nodes = {
    '[data-quote-viewport]': viewport,
    '[data-quote-board]': board,
    '[data-quote-zoom-label]': label,
    '[data-quote-zoom="out"]': minus,
    '[data-quote-zoom="in"]': plus,
    '[data-quote-zoom="reset"]': reset,
  };
  const original = globalThis.ResizeObserver;
  globalThis.ResizeObserver = class {
    observe() {}
    disconnect() {}
  };
  t.after(() => {
    globalThis.ResizeObserver = original;
  });
  const cleanup = enableQuoteCanvas({ querySelector: (selector) => nodes[selector] });
  const initialTransform = board.style.transform,
    initialLabel = label.textContent;
  const emit = (type, touches) => {
    const event = new Event(type, { cancelable: true });
    Object.defineProperty(event, 'touches', { value: touches });
    viewport.dispatchEvent(event);
    return event;
  };
  const one = [{ clientX: 100, clientY: 100 }];
  assert.equal(emit('touchstart', one).defaultPrevented, false);
  assert.equal(emit('touchmove', [{ clientX: 100, clientY: 180 }]).defaultPrevented, false);
  assert.equal(board.style.transform, initialTransform);
  assert.equal(
    emit('touchstart', [
      { clientX: 100, clientY: 100 },
      { clientX: 200, clientY: 100 },
    ]).defaultPrevented,
    true,
  );
  assert.equal(
    emit('touchmove', [
      { clientX: 80, clientY: 140 },
      { clientX: 280, clientY: 140 },
    ]).defaultPrevented,
    true,
  );
  assert.notEqual(label.textContent, initialLabel);
  assert.notEqual(board.style.transform, initialTransform);
  assert.equal(emit('touchmove', one).defaultPrevented, true); // lifting one finger must not jump the page
  emit('touchend', []);
  reset.dispatchEvent(new Event('click'));
  assert.equal(board.style.transform, initialTransform);
  assert.equal(label.textContent, initialLabel);
  plus.dispatchEvent(new Event('click'));
  assert.notEqual(label.textContent, initialLabel);
  cleanup();
  const stopped = board.style.transform;
  plus.dispatchEvent(new Event('click'));
  assert.equal(board.style.transform, stopped);
});
