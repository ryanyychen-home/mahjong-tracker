import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createSeasonalGreeting, seasonalGreetingContent } from '../public/seasonal-greeting.js';

function fixture(season = 'christmas') {
  const dom = new JSDOM('<html><body><h1 class="welcome-heading">Greeting</h1></body></html>');
  const doc = dom.window.document;
  doc.documentElement.dataset.season = season;
  let time = 0;
  let hidden = false;
  let next = 0;
  const timers = new Map();
  Object.defineProperty(doc, 'hidden', { get: () => hidden });
  const greeting = createSeasonalGreeting(doc, {
    now: () => time,
    schedule: (fn, ms) => {
      const id = ++next;
      timers.set(id, { fn, due: time + ms });
      return id;
    },
    cancel: (id) => timers.delete(id),
  });
  return {
    doc,
    greeting,
    active: () => doc.querySelector('h1')?.classList.contains('is-seasonal-greeting'),
    advance(ms) {
      time += ms;
      for (const [id, timer] of timers) {
        if (timer.due <= time) {
          timers.delete(id);
          timer.fn();
        }
      }
    },
    visibility(value) {
      hidden = value;
      doc.dispatchEvent(new dom.window.Event('visibilitychange'));
    },
  };
}

test('greeting expires after 3.5 seconds even when automatic updates replace the heading', () => {
  const f = fixture();
  f.greeting.sync();
  assert.equal(f.active(), true);
  f.advance(1000);
  f.doc.body.innerHTML = '<h1 class="welcome-heading">Updated greeting</h1>';
  f.greeting.sync();
  assert.equal(f.active(), true);
  f.advance(2500);
  assert.equal(f.active(), false);
  f.greeting.sync();
  assert.equal(f.active(), false);
});

test('foreground returns and explicit navigation or refresh triggers replay the greeting', () => {
  const f = fixture();
  f.greeting.sync();
  f.visibility(true);
  assert.equal(f.active(), false);
  f.visibility(false);
  assert.equal(f.active(), true);
  f.advance(3500);
  f.greeting.show();
  assert.equal(f.active(), true);
  f.doc.body.innerHTML = '';
  f.greeting.sync();
  f.doc.body.innerHTML = '<h1 class="welcome-heading">Returned lobby</h1>';
  f.greeting.sync();
  assert.equal(f.active(), false);
  f.greeting.show();
  assert.equal(f.active(), true);
});

test('greeting is disabled outside Christmas and does not queue on unrelated pages', () => {
  const f = fixture('');
  f.greeting.sync();
  f.greeting.show();
  assert.equal(f.active(), false);
  f.doc.documentElement.dataset.season = 'christmas';
  f.doc.body.innerHTML = '';
  f.visibility(true);
  f.visibility(false);
  f.doc.body.innerHTML = '<h1 class="welcome-heading">Lobby</h1>';
  f.greeting.sync();
  assert.equal(f.active(), false);
});

test('opening and lobby navigation expose festive state before the heading is inserted', () => {
  const f = fixture();
  assert.equal(f.greeting.isActive(), true);
  f.greeting.sync();
  f.advance(3500);
  assert.equal(f.greeting.isActive(), false);
  f.doc.body.innerHTML = '';
  f.greeting.prepare();
  f.advance(3000); // Loading time must not consume the greeting.
  assert.equal(f.greeting.isActive(), true);
  f.doc.body.innerHTML = `<h1 class="welcome-heading${f.greeting.isActive() ? ' is-seasonal-greeting' : ''}">Lobby</h1>`;
  assert.equal(f.active(), true);
  f.greeting.sync();
  f.advance(3499);
  assert.equal(f.active(), true);
  f.advance(1);
  assert.equal(f.active(), false);
});

test('profile link is inert during the greeting and crossfade, then becomes usable again', () => {
  const f = fixture();
  f.doc.querySelector('h1').innerHTML =
    '<span class="welcome-usual-greeting"><a href="/rankings#profile">Player</a></span>';
  const usual = f.doc.querySelector('.welcome-usual-greeting');
  f.greeting.sync();
  assert.equal(usual.hasAttribute('inert'), true);
  f.advance(3500);
  assert.equal(f.active(), false);
  assert.equal(usual.hasAttribute('inert'), true);
  f.advance(419);
  assert.equal(usual.hasAttribute('inert'), true);
  f.advance(1);
  assert.equal(usual.hasAttribute('inert'), false);
  f.greeting.show();
  assert.equal(usual.hasAttribute('inert'), true);
});

test('New Year uses the English greeting and shares the non-blocking lifecycle', () => {
  const f = fixture('newyear');
  f.doc.querySelector('h1').innerHTML = seasonalGreetingContent('newyear');
  assert.equal(f.doc.querySelector('h1').textContent, 'Happy New Year!');
  assert.ok(f.doc.querySelector('.welcome-greeting-ornament[aria-hidden="true"]'));
  assert.equal(f.doc.querySelector('.welcome-greeting-fireworks'), null);
  assert.equal(f.doc.querySelector('.greeting-english').textContent, 'Happy New Year!');
  assert.doesNotMatch(f.doc.body.innerHTML, /聖誕/);
  f.greeting.sync();
  assert.equal(f.active(), true);
  f.advance(3500);
  assert.equal(f.active(), false);
  f.visibility(true);
  f.visibility(false);
  assert.equal(f.active(), true);
  assert.match(seasonalGreetingContent('christmas'), /Merry.*Xmas/);
  assert.equal(seasonalGreetingContent('default'), '');
});
