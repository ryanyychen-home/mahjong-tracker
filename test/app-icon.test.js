import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { JSDOM } from 'jsdom';

const script = readFileSync(new URL('../public/app-icon.js', import.meta.url), 'utf8');
function boot(saved, season = 'christmas') {
  const events = {};
  const link = (href) => ({
    dataset: {},
    attrs: { href },
    getAttribute(k) {
      return this.attrs[k];
    },
    setAttribute(k, v) {
      this.attrs[k] = v;
    },
  });
  const icons = [link('/apple-touch-icon-v2.png'), link('/favicon.ico'), link('/favicon-32.png')];
  const manifest = link('/manifest.webmanifest');
  const buttons = ['default', 'theme'].map((value) => ({
    dataset: { appIcon: value },
    setAttribute(k, v) {
      this[k] = v;
    },
  }));
  const storage = new Map(saved ? [['mahjong-app-icon:a', saved]] : []);
  const document = {
    documentElement: { dataset: { season } },
    querySelectorAll(selector) {
      return selector === 'button[data-app-icon]' ? buttons : icons;
    },
    querySelector() {
      return manifest;
    },
    addEventListener(type, fn) {
      events[type] = fn;
    },
  };
  vm.runInNewContext(script, {
    document,
    window: {
      addEventListener(type, fn) {
        events[type] = fn;
      },
    },
    localStorage: { getItem: (k) => storage.get(k), setItem: (k, v) => storage.set(k, v) },
  });
  events['app-icon-profile']({ detail: { playerId: 'a' } });
  return { icons, manifest, buttons, storage, events, document };
}

test('default/theme icon choices persist per player and choose the active season artwork', () => {
  for (const [season, version] of [
    ['christmas', 2],
    ['newyear', 1],
  ]) {
    const env = boot(undefined, season);
    assert.deepEqual(
      env.buttons.map((button) => button.dataset.appIcon),
      ['default', 'theme'],
    );
    assert.equal(env.manifest.attrs.href, '/manifest.webmanifest');
    for (const choice of ['theme', 'default', 'theme']) {
      const button = env.buttons.find((b) => b.dataset.appIcon === choice);
      env.events.click({ target: { closest: () => button } });
      env.events.DOMContentLoaded();
      assert.equal(env.storage.get('mahjong-app-icon:a'), choice);
      assert.equal(
        env.icons[0].attrs.href,
        choice === 'theme'
          ? `/apple-touch-icon-v2_${season}.png?v=${version}`
          : '/apple-touch-icon-v2.png',
      );
      assert.equal(
        env.manifest.attrs.href,
        choice === 'theme' ? `/manifest_${season}.webmanifest` : '/manifest.webmanifest',
      );
      assert.equal(button['aria-pressed'], 'true');
    }
    env.events['app-icon-profile']({ detail: { playerId: 'b' } });
    assert.equal(env.document.documentElement.dataset.appIcon, 'default');
    env.events['app-icon-profile']({ detail: { playerId: 'a' } });
    assert.equal(env.document.documentElement.dataset.appIcon, 'theme');
    env.events['app-icon-profile']({ detail: { playerId: null } });
    assert.equal(env.document.documentElement.dataset.appIcon, 'default');
    assert.equal(boot('theme', season).document.documentElement.dataset.appIcon, 'theme');
  }
});
test('legacy seasonal preferences migrate to theme and follow the next seasonal mode', () => {
  for (const saved of ['christmas', 'newyear']) {
    const env = boot(saved, 'christmas');
    assert.equal(env.storage.get('mahjong-app-icon:a'), 'theme');
    env.document.documentElement.dataset.season = 'newyear';
    env.events.DOMContentLoaded();
    assert.equal(env.icons[0].attrs.href, '/apple-touch-icon-v2_newyear.png?v=1');
    assert.equal(env.manifest.attrs.href, '/manifest_newyear.webmanifest');
  }
});
test('default season uses originals while retaining the themed preference', () => {
  const env = boot('theme', 'default');
  assert.equal(env.document.documentElement.dataset.appIcon, 'default');
  assert.equal(env.manifest.attrs.href, '/manifest.webmanifest');
  assert.equal(env.storage.get('mahjong-app-icon:a'), 'theme');
});
test('cross-tab preference updates can restore default artwork without stale paths', () => {
  const env = boot('theme', 'newyear');
  env.events.storage({ key: 'mahjong-app-icon:a', newValue: 'default' });
  assert.equal(env.icons[0].attrs.href, '/apple-touch-icon-v2.png');
  env.events.storage({ key: 'mahjong-app-icon:a', newValue: 'theme' });
  assert.equal(env.icons[0].attrs.href, '/apple-touch-icon-v2_newyear.png?v=1');
  assert.equal(boot('invalid').document.documentElement.dataset.appIcon, 'default');
});

test('unrelated page clicks cannot change the icon preference', () => {
  const dom = new JSDOM(
    '<html data-season="newyear"><body><button data-app-icon="default">Default</button><button data-app-icon="theme">Theme</button><button id="other">Other action</button></body></html>',
    { url: 'https://example.test', runScripts: 'outside-only' },
  );
  dom.window.eval(script);
  dom.window.document.dispatchEvent(
    new dom.window.CustomEvent('app-icon-profile', { detail: { playerId: 'a' } }),
  );
  dom.window.document.querySelector('[data-app-icon="theme"]').click();
  assert.equal(dom.window.localStorage.getItem('mahjong-app-icon:a'), 'theme');
  dom.window.document.querySelector('[data-app-icon="default"]').click();
  dom.window.document.querySelector('#other').click();
  dom.window.document.body.click();
  assert.equal(dom.window.localStorage.getItem('mahjong-app-icon:a'), 'default');
  assert.equal(dom.window.document.documentElement.hasAttribute('aria-pressed'), false);
  dom.window.close();
});
