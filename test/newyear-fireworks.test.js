import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { enableNewYearFireworksBounds } from '../public/newyear-fireworks.js';

function fixture(season = 'newyear') {
  const dom = new JSDOM(
    `<html data-season="${season}"><body><div class="newyear-fireworks"></div><main id="app"><div class="welcome-intro"></div><article class="history-card"></article></main></body></html>`,
  );
  const view = dom.window;
  const doc = view.document;
  const frames = new Map();
  let next = 0;
  let edge = 520;
  view.innerHeight = 800;
  view.requestAnimationFrame = (callback) => {
    frames.set(++next, callback);
    return next;
  };
  view.cancelAnimationFrame = (id) => frames.delete(id);
  doc.querySelector('.history-card').getBoundingClientRect = () => ({ top: edge });
  doc.querySelector('.welcome-intro').getBoundingClientRect = () => ({ bottom: 420 });
  const layer = doc.querySelector('.newyear-fireworks');
  const dispose = enableNewYearFireworksBounds(doc);
  return {
    doc,
    view,
    layer,
    frames,
    edge: (value) => (edge = value),
    event: (name) => view.dispatchEvent(new view.Event(name)),
    async draw() {
      await Promise.resolve();
      for (const [id, callback] of [...frames]) {
        frames.delete(id);
        callback();
      }
    },
    close() {
      dispose();
      assert.equal(frames.size, 0);
      dom.window.close();
    },
  };
}

test('firework bounds follow the first card while scrolling and disappear once it reaches the top', async () => {
  const f = fixture();
  assert.equal(f.layer.style.height, '520px');
  f.edge(220);
  for (let i = 0; i < 3; i++) f.event('scroll');
  assert.equal(f.frames.size, 1);
  await f.draw();
  assert.equal(f.layer.style.height, '220px');
  f.edge(-10);
  f.event('scroll');
  await f.draw();
  assert.equal(f.layer.style.height, '0px');
  f.edge(1200);
  f.event('resize');
  await f.draw();
  assert.equal(f.layer.style.height, '800px');
  f.close();
});

test('navigation removes the firework region and lobby rerender restores its measured boundary', async () => {
  const f = fixture();
  f.doc.querySelector('#app').innerHTML = '<h1>Rankings</h1>';
  await f.draw();
  assert.equal(f.layer.style.height, '0px');
  f.doc.querySelector('#app').innerHTML =
    '<div class="welcome-intro"></div><article class="session-card"></article>';
  f.doc.querySelector('.session-card').getBoundingClientRect = () => ({ top: 610 });
  await f.draw();
  assert.equal(f.layer.style.height, '610px');
  f.close();
});

test('an empty lobby bounds fireworks to the introduction and other themes are untouched', () => {
  const f = fixture();
  f.doc.querySelector('.history-card').remove();
  f.event('pageshow');
  return f.draw().then(() => {
    assert.equal(f.layer.style.height, '420px');
    f.close();
    for (const season of ['default', 'christmas']) {
      const other = fixture(season);
      assert.equal(other.layer.style.height, '');
      assert.equal(other.frames.size, 0);
      other.close();
    }
  });
});

test('only firework bursts are inside the clipping layer; confetti remains full-screen', () => {
  const dom = new JSDOM(readFileSync(new URL('../public/index.html', import.meta.url), 'utf8'));
  const doc = dom.window.document;
  assert.equal(doc.querySelectorAll('.newyear-fireworks > b').length, 3);
  assert.equal(doc.querySelectorAll('.newyear-fireworks .newyear-greeting-show > span').length, 12);
  assert.equal(doc.querySelectorAll('.newyear-ambient > i').length, 10);
  assert.equal(doc.querySelector('.newyear-fireworks i'), null);
  dom.window.close();
});
