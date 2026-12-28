import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import {
  openScoreEditor,
  closeScoreEditor,
  captureScoreEditor,
  finishScoreEditor,
} from '../public/score-editor.js';

test('editing replaces the middle result in order and cancellation restores it with reverse animation', async () => {
  const dom = new JSDOM(
    `<section class="my-session-results"><button class="range-add">Add</button><div id="my-score-editor" hidden></div><div class="range-ledger">${['a', 'b', 'c'].map((id) => `<div data-result-row="${id}"><button data-action="range-edit">Edit ${id}</button></div>`).join('')}</div></section>`,
  );
  const doc = dom.window.document,
    editor = doc.querySelector('#my-score-editor'),
    rows = [...doc.querySelectorAll('[data-result-row]')],
    add = doc.querySelector('.range-add');
  dom.window.matchMedia = () => ({ matches: false });
  const animations = [];
  dom.window.HTMLElement.prototype.getBoundingClientRect = function () {
    return { height: this === editor ? 420 : 72 };
  };
  dom.window.HTMLElement.prototype.animate = function (frames, options) {
    const animation = { finished: Promise.resolve(), cancel() {} };
    animations.push({ element: this, frames, options, animation });
    return animation;
  };
  openScoreEditor(
    editor,
    rows[1].firstElementChild,
    '<form data-entry="b"><input value="unchanged"></form>',
  );
  assert.equal(editor.previousElementSibling, rows[0]);
  assert.equal(editor.nextElementSibling, rows[1]);
  assert.equal(rows[1].hidden, true);
  assert.equal(add.hidden, false);
  assert.equal(rows.filter((row) => !row.hidden).length, 2);
  assert.deepEqual(animations.at(-1).frames, [{ height: '72px' }, { height: '420px' }]);
  const snapshot = captureScoreEditor(editor.querySelector('form'));
  closeScoreEditor(editor);
  assert.equal(editor.hidden, true);
  assert.equal(rows[1].hidden, false);
  assert.equal(rows[1].textContent, 'Edit b');
  assert.equal(editor.nextElementSibling.className, 'range-ledger');
  assert.equal(doc.activeElement, rows[1].firstElementChild);
  assert.deepEqual(animations.at(-1).frames, [{ height: '420px' }, { height: '72px' }]);
  finishScoreEditor(doc, snapshot);
  assert.equal(animations.at(-1).element, rows[1]);
  openScoreEditor(
    editor,
    rows[1].firstElementChild,
    '<form data-entry="b" data-dirty="true"><input value="unsaved"></form>',
  );
  const beforeSwitch = animations.length;
  openScoreEditor(editor, add, '<form data-entry=""></form>');
  assert.equal(animations.length, beforeSwitch + 2);
  assert.equal(animations.at(-2).element, rows[1]);
  assert.equal(animations.at(-1).element, editor);
  assert.equal(animations.at(-2).options.easing, animations.at(-1).options.easing);
  assert.equal(animations.at(-2).options.duration, animations.at(-1).options.duration);
  assert.equal(animations.at(-2).animation.startTime, animations.at(-1).animation.startTime);
  assert.equal(rows[1].hidden, false);
  assert.equal(rows[1].textContent, 'Edit b');
  assert.equal(editor.querySelector('form').dataset.entry, '');
  assert.equal(editor.querySelector('input'), null);
  assert.equal(add.hidden, true);
  const fresh = captureScoreEditor(editor.querySelector('form'));
  const row = doc.createElement('div');
  row.dataset.resultRow = 'd';
  doc.querySelector('.range-ledger').append(row);
  finishScoreEditor(doc, fresh);
  assert.equal(animations.at(-1).element, row);
  closeScoreEditor(editor);
  assert.equal(add.hidden, false);
  await Promise.resolve();
  dom.window.close();
});

test('auto-scroll leaves four percent clearance, accounts for bottom navigation, and aligns tall forms at the top', async () => {
  const { revealScoreEditor } = await import('../public/score-editor.js');
  const dom = new JSDOM('<div class="tabs"></div><div id="editor"></div>');
  const win = dom.window,
    editor = win.document.querySelector('#editor'),
    bar = win.document.querySelector('.tabs');
  Object.defineProperty(win, 'innerHeight', { value: 1000 });
  win.matchMedia = () => ({ matches: false });
  const moves = [];
  win.scrollBy = (options) => moves.push(options);
  let rect = { top: 500, bottom: 1100, height: 600 };
  editor.getBoundingClientRect = () => rect;
  revealScoreEditor(editor);
  assert.deepEqual(moves.pop(), { top: 140, behavior: 'smooth' });
  rect = { top: 10, bottom: 610, height: 600 };
  revealScoreEditor(editor);
  assert.equal(moves.length, 0);
  rect = { top: 100, bottom: 700, height: 600 };
  revealScoreEditor(editor);
  assert.equal(moves.length, 0);
  bar.style.position = 'fixed';
  bar.getBoundingClientRect = () => ({ top: 800, height: 200 });
  rect = { top: 300, bottom: 900, height: 600 };
  revealScoreEditor(editor);
  assert.equal(moves.pop().top, 140);
  rect = { top: 200, bottom: 1100, height: 900 };
  revealScoreEditor(editor);
  assert.equal(moves.pop().top, 160);
  win.matchMedia = () => ({ matches: true });
  revealScoreEditor(editor);
  assert.equal(moves.pop().behavior, 'instant');
  dom.window.close();
});

test('closing scrolls upward with the home history motion while the row collapses', async () => {
  const dom = new JSDOM(
    '<section class="my-session-results"><div id="my-score-editor" hidden></div><div data-result-row="a"><button data-action="range-edit">Edit</button></div></section>',
  );
  const win = dom.window,
    doc = win.document,
    editor = doc.querySelector('#my-score-editor'),
    row = doc.querySelector('[data-result-row]');
  win.matchMedia = () => ({ matches: false });
  win.HTMLElement.prototype.getBoundingClientRect = function () {
    return { height: this === editor ? 420 : 72, width: 300 };
  };
  let frame;
  win.requestAnimationFrame = (callback) => {
    frame = callback;
    return 1;
  };
  Object.defineProperty(win, 'innerHeight', { value: 600 });
  Object.defineProperty(doc.documentElement, 'scrollHeight', { value: 1600 });
  win.scrollTo = ({ top }) => {
    win.scrollY = top;
  };
  openScoreEditor(
    editor,
    row.firstElementChild,
    '<form data-entry="a"><textarea>Keep visible</textarea></form>',
  );
  win.scrollY = 800;
  closeScoreEditor(editor);
  assert.equal(editor.hidden, true);
  assert.equal(row.hidden, false);
  assert.equal(doc.documentElement.style.minHeight, '1600px');
  frame(0);
  frame(160);
  assert.ok(win.scrollY < 800 && win.scrollY > 652);
  frame(340);
  assert.equal(win.scrollY, 652);
  assert.equal(doc.documentElement.style.minHeight, '');
  dom.window.close();
});

test('Add appears after the new row collapses and expands its slot to push results downward', async () => {
  const dom = new JSDOM(
    '<section class="my-session-results"><button class="range-add">Add</button><div data-result-row="new">New result</div></section>',
  );
  const doc = dom.window.document,
    win = dom.window,
    add = doc.querySelector('button'),
    row = doc.querySelector('[data-result-row]');
  win.matchMedia = () => ({ matches: false });
  const calls = [];
  let finishRow, finishSlot;
  row.getBoundingClientRect = () => ({ height: 72 });
  row.animate = (frames) => {
    calls.push('row');
    return {
      finished: new Promise((resolve) => {
        finishRow = resolve;
      }),
      cancel() {},
    };
  };
  add.animate = () => {};
  win.HTMLElement.prototype.animate = function (frames) {
    calls.push('slot');
    assert.equal(frames[0].height, '0px');
    return {
      finished: new Promise((resolve) => {
        finishSlot = resolve;
      }),
    };
  };
  const done = finishScoreEditor(doc, { height: 420, entry: '', ids: new Set() });
  assert.equal(add.hidden, true);
  assert.deepEqual(calls, ['row']);
  finishRow();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(add.hidden, false);
  assert.equal(add.parentElement.className, 'score-add-reveal');
  assert.deepEqual(calls, ['row', 'slot']);
  finishSlot();
  await done;
  assert.equal(add.parentElement.className, 'my-session-results');
  dom.window.close();
});

test('deleting thins the saved row upward and removes its gap before removing the element', async () => {
  const { removeScoreRow } = await import('../public/score-editor.js');
  const dom = new JSDOM(
    '<div style="row-gap:12px"><div data-result-row="a">First</div><div data-result-row="b">Second</div><div data-result-row="c">Third</div></div>',
  );
  const win = dom.window,
    doc = win.document,
    row = doc.querySelector('[data-result-row="b"]');
  win.matchMedia = () => ({ matches: false });
  row.getBoundingClientRect = () => ({ height: 80 });
  let finish;
  row.animate = (frames, options) => {
    assert.equal(frames[0].height, '80px');
    assert.equal(frames[1].height, '0px');
    assert.equal(frames[1].marginBottom, '-12px');
    assert.equal(options.fill, 'forwards');
    return {
      finished: new Promise((resolve) => {
        finish = resolve;
      }),
    };
  };
  const deleting = removeScoreRow(row);
  assert.equal(row.isConnected, true);
  assert.equal(row.style.overflow, 'clip');
  finish();
  await deleting;
  assert.equal(row.isConnected, false);
  assert.deepEqual(
    [...doc.querySelectorAll('[data-result-row]')].map((r) => r.dataset.resultRow),
    ['a', 'c'],
  );
  win.matchMedia = () => ({ matches: true });
  await removeScoreRow(doc.querySelector('[data-result-row="a"]'));
  assert.equal(doc.querySelectorAll('[data-result-row]').length, 1);
  dom.window.close();
});
