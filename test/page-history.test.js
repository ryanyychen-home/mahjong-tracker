import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createPageHistory, createSubtabScroll } from '../public/page-history.js';

function fixture(limit = 8) {
  const dom = new JSDOM('<main><input value="original"></main>', {
    url: 'https://app.test/sessions',
    pretendToBeVisual: true,
  });
  const win = dom.window,
    main = win.document.querySelector('main'),
    frames = [],
    moves = [];
  win.scrollTo = (options) => {
    moves.push(options);
    win.scrollX = options.left;
    win.scrollY = options.top;
  };
  win.requestAnimationFrame = (callback) => {
    frames.push(callback);
    return frames.length;
  };
  const coordinator = createPageHistory({
    win,
    limit,
    capture: () => ({ nodes: [...main.childNodes] }),
  });
  const frame = () => {
    for (const callback of frames.splice(0)) callback();
  };
  const traverse = (method) =>
    new Promise((resolve) => {
      win.addEventListener('popstate', () => resolve(coordinator.restore()), { once: true });
      win.history[method]();
    });
  return {
    win,
    main,
    coordinator,
    frame,
    moves,
    traverse,
    close() {
      coordinator.dispose();
      dom.window.close();
    },
  };
}

test('native Back and Forward restore actual form nodes, values and each entry scroll position', async () => {
  const f = fixture(),
    input = f.main.querySelector('input');
  input.value = 'unfinished 99';
  f.win.scrollY = 480;
  f.coordinator.pushState({ profileSource: '/sessions' }, '', '/rankings#total');
  f.main.innerHTML = '<h1>Rankings</h1>';
  f.win.scrollY = 120;
  let restored = await f.traverse('back');
  f.main.replaceChildren(...restored.snapshot.nodes);
  assert.equal(f.main.querySelector('input'), input);
  assert.equal(input.value, 'unfinished 99');
  f.coordinator.restoreScroll(restored.scroll);
  f.frame();
  f.frame();
  assert.equal(f.win.scrollY, 480);
  assert.equal(f.win.history.scrollRestoration, 'manual');
  restored = await f.traverse('forward');
  assert.equal(restored.snapshot.nodes[0].textContent, 'Rankings');
  assert.equal(restored.scroll.y, 120);
  assert.equal(f.win.history.state.profileSource, '/sessions');
  f.close();
});

test('two history entries for the same URL retain independent forms and duplicate restore events do nothing', async () => {
  const f = fixture();
  f.main.querySelector('input').value = 'first';
  f.coordinator.pushState({}, '', '/sessions');
  f.main.innerHTML = '<input value="second">';
  f.coordinator.pushState({}, '', '/profile');
  f.main.innerHTML = '<h1>Profile</h1>';
  const second = await f.traverse('back');
  assert.equal(second.snapshot.nodes[0].value, 'second');
  f.main.replaceChildren(...second.snapshot.nodes);
  assert.equal(f.coordinator.restore().changed, false);
  const first = await f.traverse('back');
  assert.equal(first.snapshot.nodes[0].value, 'first');
  f.close();
});

test('an obsolete restoration callback cannot scroll a newly tapped page', async () => {
  const f = fixture();
  f.win.scrollY = 600;
  f.coordinator.pushState({}, '', '/profile');
  f.main.innerHTML = '<h1>Profile</h1>';
  const restored = await f.traverse('back');
  f.coordinator.restoreScroll(restored.scroll);
  f.coordinator.pushState({}, '', '/rankings#trend');
  f.frame();
  f.frame();
  assert.deepEqual(f.moves, []);
  f.close();
});

test('scroll snapshots respect fixed-body dialog locks and pagehide preserves existing navigation state', async () => {
  const f = fixture();
  f.win.document.body.style.cssText = 'position:fixed;top:-240px;left:-5px';
  f.coordinator.replaceState({ installSource: '/profile' }, '', '/sessions');
  f.win.dispatchEvent(new f.win.Event('pagehide'));
  assert.equal(f.win.history.state.installSource, '/profile');
  assert.equal(f.win.history.state.__mahjongPage.y, 240);
  f.coordinator.pushState({}, '', '/install');
  f.main.innerHTML = '<h1>Install</h1>';
  f.win.document.body.style.cssText = '';
  const restored = await f.traverse('back');
  assert.deepEqual(restored.scroll, { x: 5, y: 240 });
  f.close();
});

test('old entries are evicted from the bounded DOM cache and remain navigable', async () => {
  const f = fixture(2);
  for (const destination of ['/profile', '/rankings#total', '/payments']) {
    f.coordinator.pushState({}, '', destination);
    f.main.innerHTML = `<h1>${destination}</h1>`;
  }
  await f.traverse('back');
  await f.traverse('back');
  const oldest = await f.traverse('back');
  assert.equal(oldest.changed, true);
  assert.equal(oldest.snapshot, null);
  assert.equal(f.win.location.pathname, '/sessions');
  f.close();
});

test('first subtab visits start at the top and returning restores each independent position', () => {
  const f = fixture();
  f.win.document.documentElement.dataset.appDisplay = 'standalone';
  const tabs = createSubtabScroll({ win: f.win });
  tabs.reset('/rankings');
  f.win.scrollY = 720;
  tabs.switchTo('total', 'trend', () => {});
  assert.equal(f.win.scrollY, 0);
  f.frame();
  f.frame();
  f.win.scrollY = 260;
  tabs.switchTo('trend', 'total', () => {});
  assert.equal(f.win.scrollY, 720);
  f.frame();
  f.frame();
  f.win.scrollY = 540;
  tabs.switchTo('total', 'trend', () => {});
  assert.equal(f.win.scrollY, 260);
  f.frame();
  f.frame();
  tabs.switchTo('trend', 'total', () => {});
  assert.equal(f.win.scrollY, 540);
  f.close();
});

test('main navigation resets subtab positions while same-page history traversal preserves them', () => {
  const f = fixture();
  f.win.document.documentElement.dataset.appDisplay = 'standalone';
  const tabs = createSubtabScroll({ win: f.win });
  tabs.reset('/payments');
  f.win.scrollY = 500;
  tabs.switchTo('balances', 'plan', () => {});
  tabs.enter('/payments');
  tabs.switchTo('plan', 'balances', () => {});
  assert.equal(f.win.scrollY, 500);
  tabs.enter('/rankings');
  tabs.enter('/payments');
  tabs.switchTo('balances', 'plan', () => {});
  assert.equal(f.win.scrollY, 0);
  f.win.scrollY = 320;
  tabs.remember('plan');
  tabs.reset('/payments');
  tabs.switchTo('balances', 'plan', () => {});
  assert.equal(f.win.scrollY, 0);
  f.close();
});

test('rapid subtab changes and page navigation cancel earlier deferred scroll restorations', () => {
  const f = fixture();
  f.win.document.documentElement.dataset.appDisplay = 'standalone';
  const tabs = createSubtabScroll({ win: f.win });
  tabs.reset('/sessions/one');
  f.win.scrollY = 600;
  tabs.switchTo('mine', 'overview', () => {});
  f.win.scrollY = 200;
  tabs.switchTo('overview', 'games', () => {});
  tabs.switchTo('games', 'mine', () => {});
  f.frame();
  f.frame();
  assert.equal(f.win.scrollY, 600);
  tabs.switchTo('mine', 'overview', () => {});
  tabs.reset('/sessions/two');
  f.win.scrollY = 90;
  f.frame();
  f.frame();
  assert.equal(f.win.scrollY, 90);
  f.close();
});

test('browser subtab switches always start at the top, including previously visited subtabs', () => {
  const f = fixture();
  f.win.document.documentElement.dataset.appDisplay = 'browser';
  const tabs = createSubtabScroll({ win: f.win });
  tabs.reset('/rankings');
  f.win.scrollY = 720;
  tabs.switchTo('total', 'trend', () => {});
  assert.equal(f.win.scrollY, 0);
  f.frame();
  f.frame();
  f.win.scrollY = 260;
  tabs.switchTo('trend', 'total', () => {});
  f.frame();
  f.frame();
  assert.equal(f.win.scrollY, 0);
  f.win.scrollY = 430;
  tabs.switchTo('total', 'trend', () => {});
  f.frame();
  f.frame();
  assert.equal(f.win.scrollY, 0);
  f.close();
});
