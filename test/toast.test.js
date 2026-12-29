import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createToast } from '../public/toast.js';

function fixture(popover = true) {
  const window = new JSDOM(
    '<body><dialog id="modal"></dialog><div id="toast" role="status"></div></body>',
  ).window;
  const element = window.document.querySelector('#toast');
  const dialog = window.document.querySelector('#modal');
  let open = false;
  const shows = [];
  if (popover) {
    element.showPopover = () => {
      open = true;
      shows.push(element.parentNode);
    };
    element.hidePopover = () => {
      open = false;
    };
    element.matches = (selector) => selector === ':popover-open' && open;
  }
  const handlers = {};
  const timers = new Map();
  let nextTimer = 0;
  const viewport = {
    width: 390,
    height: 844,
    offsetLeft: 0,
    offsetTop: 0,
    addEventListener: (name, fn) => {
      handlers[name] = fn;
    },
  };
  const view = {
    innerWidth: 390,
    innerHeight: 844,
    visualViewport: viewport,
    addEventListener() {},
    setTimeout(fn) {
      const id = ++nextTimer;
      timers.set(id, fn);
      return id;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
  };
  const toast = createToast(element, { view, activeDialog: () => dialog });
  return { window, element, dialog, toast, timers, viewport, handlers, shows, isOpen: () => open };
}

test('pill messages escape the active dialog using a manual top-layer popover and survive dialog closure', () => {
  const f = fixture();
  f.toast.show('Saved');
  assert.equal(f.element.getAttribute('popover'), 'manual');
  assert.equal(f.element.parentNode, f.window.document.body);
  assert.equal(f.isOpen(), true);
  f.dialog.open = true;
  f.toast.sync();
  assert.equal(f.shows.at(-1), f.dialog);
  assert.equal(f.element.textContent, 'Saved');
  assert.equal(f.timers.size, 1);
  f.dialog.open = false;
  f.toast.sync();
  assert.equal(f.shows.at(-1), f.window.document.body);
  f.toast.show('<error>');
  assert.equal(f.element.textContent, '<error>');
  assert.equal(f.element.children.length, 0);
  assert.equal(f.timers.size, 1);
  [...f.timers.values()][0]();
  assert.equal(f.isOpen(), false);
  assert.equal(f.element.classList.contains('is-visible'), false);
});

test('pill position follows the visual viewport when the keyboard or pinch zoom changes the screen', () => {
  const f = fixture();
  f.toast.show('Saved');
  Object.assign(f.viewport, { width: 320, height: 400, offsetLeft: 20, offsetTop: 30 });
  f.handlers.resize();
  assert.equal(f.element.style.getPropertyValue('--toast-center'), '180px');
  assert.equal(f.element.style.getPropertyValue('--toast-width'), '320px');
  assert.equal(f.element.style.getPropertyValue('--toast-height'), '400px');
  assert.equal(f.element.style.getPropertyValue('--toast-bottom-inset'), '414px');
});

test('older browsers use an unclipped dialog host while preserving an internally scrolling modal body', () => {
  const f = fixture(false);
  f.dialog.open = true;
  f.toast.show('Saved');
  assert.equal(f.dialog.classList.contains('toast-fallback-host'), true);
  assert.equal(f.element.hasAttribute('popover'), false);
  f.toast.hide();
  assert.equal(f.dialog.classList.contains('toast-fallback-host'), false);
  f.toast.show('Again');
  f.dialog.open = false;
  f.toast.sync();
  assert.equal(f.element.parentNode, f.window.document.body);
  assert.equal(f.dialog.classList.contains('toast-fallback-host'), false);
});

test('Undo runs once, remains busy while pending, and preserves a newer success message', async () => {
  const f = fixture();
  let resolve,
    calls = 0;
  const done = new Promise((finish) => {
    resolve = finish;
  });
  f.toast.show('Left session', {
    onAction: async () => {
      calls++;
      await done;
      f.toast.show('Restored');
    },
  });
  const button = f.element.querySelector('button');
  const undo = button.onclick();
  await button.onclick();
  assert.equal(calls, 1);
  assert.equal(button.disabled, true);
  assert.equal(f.timers.size, 0);
  resolve();
  await undo;
  assert.equal(f.element.textContent, 'Restored');
  assert.equal(f.element.classList.contains('is-visible'), true);
});

test('expired and replaced Undo controls cannot act, and failures remain visible as text', async () => {
  const f = fixture();
  let calls = 0;
  f.toast.show('Removed', {
    onAction: () => {
      calls++;
    },
  });
  const previous = f.element.querySelector('button');
  const oldTimer = [...f.timers.values()][0];
  f.toast.show('New message');
  await previous.onclick();
  oldTimer();
  assert.equal(calls, 0);
  assert.equal(f.element.textContent, 'New message');
  assert.equal(f.element.classList.contains('is-visible'), true);
  f.toast.show('Removed again', {
    onAction: () => {
      throw new Error('<Cannot restore>');
    },
  });
  await f.element.querySelector('button').onclick();
  assert.equal(f.element.textContent, '<Cannot restore>');
  assert.equal(f.element.children.length, 0);
  assert.equal(f.element.classList.contains('is-visible'), true);
  f.toast.show('Will expire', {
    onAction: () => {
      calls++;
    },
  });
  const expired = f.element.querySelector('button');
  [...f.timers.values()][0]();
  await expired.onclick();
  assert.equal(calls, 0);
});
