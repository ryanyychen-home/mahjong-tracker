import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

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
  const buttons = ['default', 'christmas'].map((value) => ({
    dataset: { appIcon: value },
    setAttribute(k, v) {
      this[k] = v;
    },
  }));
  const storage = new Map(saved ? [['mahjong-app-icon:a', saved]] : []);
  const document = {
    documentElement: { dataset: { season } },
    querySelectorAll(selector) {
      return selector === '[data-app-icon]' ? buttons : icons;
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

test('icon preference defaults to originals, persists Christmas selection, and can revert without stale paths', () => {
  const env = boot();
  assert.equal(env.manifest.attrs.href, '/manifest.webmanifest');
  for (const choice of ['christmas', 'default', 'christmas']) {
    const button = env.buttons.find((b) => b.dataset.appIcon === choice);
    env.events.click({ target: { closest: () => button } });
    env.events.DOMContentLoaded();
    assert.equal(env.storage.get('mahjong-app-icon:a'), choice);
    assert.equal(
      env.manifest.attrs.href,
      choice === 'christmas' ? '/manifest_christmas.webmanifest' : '/manifest.webmanifest',
    );
    assert.equal(
      env.icons[0].attrs.href,
      choice === 'christmas'
        ? '/apple-touch-icon-v2_christmas.png?v=2'
        : '/apple-touch-icon-v2.png',
    );
    assert.equal(button['aria-pressed'], 'true');
  }
  const restored = boot('christmas');
  assert.equal(restored.document.documentElement.dataset.appIcon, 'christmas');
  assert.equal(boot('invalid').manifest.attrs.href, '/manifest.webmanifest');
  restored.events.storage({ key: 'mahjong-app-icon:a', newValue: 'default' });
  assert.equal(restored.manifest.attrs.href, '/manifest.webmanifest');
});

test('every other profile starts with the original icon and keeps an independent choice', () => {
  const env = boot('christmas');
  assert.equal(env.document.documentElement.dataset.appIcon, 'christmas');
  env.events['app-icon-profile']({ detail: { playerId: 'b' } });
  assert.equal(env.document.documentElement.dataset.appIcon, 'default');
  assert.equal(env.manifest.attrs.href, '/manifest.webmanifest');
  env.events['app-icon-profile']({ detail: { playerId: 'a' } });
  assert.equal(env.document.documentElement.dataset.appIcon, 'christmas');
  env.events['app-icon-profile']({ detail: { playerId: null } });
  assert.equal(env.document.documentElement.dataset.appIcon, 'default');
  env.storage.set('mahjong-app-icon', 'christmas');
  env.events['app-icon-profile']({ detail: { playerId: 'c' } });
  assert.equal(env.document.documentElement.dataset.appIcon, 'default');
});

test('default season uses original artwork without deleting the saved Christmas preference', () => {
  const env = boot('christmas', 'default');
  assert.equal(env.document.documentElement.dataset.appIcon, 'default');
  assert.equal(env.manifest.attrs.href, '/manifest.webmanifest');
  assert.equal(env.icons[0].attrs.href, '/apple-touch-icon-v2.png');
  assert.equal(env.storage.get('mahjong-app-icon:a'), 'christmas');
});
