import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { mountPushSettings } from '../public/push-settings.js';

test('push opt-in requests permission from the click and binds only the selected player', async (t) => {
  const calls = [],
    elements = Object.fromEntries(
      ['status', 'toggle', 'test', 'preferences'].map((key) => [
        key,
        {
          hidden: true,
          textContent: '',
          disabled: false,
          attributes: {},
          setAttribute(key, value) {
            this.attributes[key] = value;
          },
          getAttribute(key) {
            return this.attributes[key] ?? null;
          },
          removeAttribute(key) {
            delete this.attributes[key];
          },
          classList: { add() {}, remove() {} },
        },
      ]),
    );
  const previous = Object.fromEntries(
    ['navigator', 'window', 'Notification'].map((key) => [
      key,
      Object.getOwnPropertyDescriptor(globalThis, key),
    ]),
  );
  const registration = {
    pushManager: {
      getSubscription: async () => null,
      subscribe: async (options) => {
        assert.equal(options.userVisibleOnly, true);
        return { toJSON: () => ({ endpoint: 'subscription' }) };
      },
    },
  };
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      serviceWorker: {
        register: async () => {
          calls.push('register');
          return registration;
        },
        ready: Promise.resolve(registration),
      },
    },
  });
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { PushManager: {}, Notification: {} },
  });
  Object.defineProperty(globalThis, 'Notification', {
    configurable: true,
    value: {
      requestPermission: () => {
        calls.push('permission');
        return Promise.resolve('granted');
      },
    },
  });
  t.after(() => {
    for (const [key, descriptor] of Object.entries(previous)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  });
  const groups = [{ disabled: false }, { disabled: false }, { disabled: false }];
  elements.preferences.querySelectorAll = () => groups;
  let rejectPreference = false;
  let rejectTest = false;
  const toasts = [];
  const api = async (path, body) => {
    calls.push({ path, body });
    if (path === 'notifications/test' && rejectTest) throw new Error('Cannot send test');
    if (path === 'notifications/preferences' && rejectPreference) throw new Error('Cannot save');
    return { available: true, deviceEnabled: false, publicKey: 'public' };
  };
  await mountPushSettings(
    { isConnected: true, querySelector: (selector) => elements[selector.match(/push-(\w+)/)[1]] },
    { api, playerId: 'selected', toast: (message) => toasts.push(message) },
  );
  assert.equal(
    calls.some((c) => c === 'permission'),
    false,
  );
  assert.ok(groups.every((group) => group.disabled));
  const click = elements.toggle.onclick();
  assert.equal(calls.at(-1), 'permission');
  await click;
  assert.deepEqual(calls.find((c) => c.path === 'notifications/subscribe').body, {
    playerId: 'selected',
    subscription: { endpoint: 'subscription' },
  });
  assert.equal(elements.toggle.attributes['aria-checked'], 'true');
  assert.ok(groups.every((group) => !group.disabled));
  assert.equal(elements.test.hidden, false);
  const description = elements.status.textContent;
  await elements.test.onclick();
  assert.equal(toasts.at(-1), '測試通知已排入傳送。');
  assert.equal(elements.status.textContent, description);
  rejectTest = true;
  await elements.test.onclick();
  assert.equal(toasts.at(-1), 'Cannot send test');
  assert.equal(elements.status.textContent, description);
  assert.equal(elements.test.disabled, false);
  const input = {
    ...elements.test,
    attributes: {},
    closest: () => null,
    dataset: { notificationCategory: 'ranking' },
    checked: true,
    disabled: false,
  };
  await elements.preferences.onchange({ target: input });
  assert.deepEqual(calls.at(-1), {
    path: 'notifications/preferences',
    body: { playerId: 'selected', category: 'ranking', enabled: true },
  });
  rejectPreference = true;
  input.checked = false;
  await elements.preferences.onchange({ target: input });
  assert.equal(input.checked, true);
  assert.equal(input.disabled, false);
  assert.equal(toasts.at(-1), 'Cannot save');
  assert.equal(elements.status.textContent, description);
  await elements.toggle.onclick();
  assert.ok(groups.every((group) => group.disabled));
  assert.equal(elements.test.hidden, true);
  assert.deepEqual(calls.at(-1), {
    path: 'notifications/unsubscribe',
    body: { playerId: 'selected' },
  });
});

test('service worker always shows push and restricts notification navigation to its origin', async () => {
  const handlers = {},
    shown = [],
    opened = [];
  const self = {
    location: { origin: 'https://mahjong.example' },
    addEventListener: (name, fn) => (handlers[name] = fn),
    registration: { showNotification: async (...args) => shown.push(args) },
    clients: { matchAll: async () => [], openWindow: async (url) => opened.push(url) },
  };
  runInNewContext(readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8'), { self, URL });
  let work;
  handlers.push({
    data: {
      json: () => {
        throw new Error('bad');
      },
    },
    waitUntil: (p) => (work = p),
  });
  await work;
  assert.equal(shown.length, 1);
  handlers.notificationclick({
    notification: { close() {}, data: { url: 'https://evil.example' } },
    waitUntil: (p) => (work = p),
  });
  await work;
  assert.equal(opened[0], 'https://mahjong.example/sessions');
});

test('category preferences are grayed out and cannot be changed without device support', async (t) => {
  const previous = Object.fromEntries(
    ['navigator', 'window'].map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { userAgent: 'iPhone' },
  });
  Object.defineProperty(globalThis, 'window', { configurable: true, value: {} });
  t.after(() => {
    for (const [key, descriptor] of Object.entries(previous)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  });
  const elements = Object.fromEntries(
    ['status', 'toggle', 'test', 'preferences'].map((key) => [
      key,
      { hidden: true, textContent: '', innerHTML: '' },
    ]),
  );
  const calls = [];
  const api = async (path, body) => {
    calls.push({ path, body });
    return {
      available: true,
      categories: {
        added: true,
        results: false,
        sessions: true,
        allSessions: false,
        payments: true,
        reminders: true,
        ranking: false,
      },
    };
  };
  await mountPushSettings(
    { isConnected: true, querySelector: (s) => elements[s.match(/push-(\w+)/)[1]] },
    { api, playerId: 'player' },
  );
  assert.match(elements.status.textContent, /加入主畫面/);
  assert.match(elements.preferences.innerHTML, /data-notification-category="reminders"/);
  assert.doesNotMatch(elements.preferences.innerHTML, /有新牌局/);
  assert.equal(elements.toggle.hidden, true);
  assert.match(elements.preferences.innerHTML, /class="notification-group" disabled/);
  const input = { dataset: { notificationCategory: 'ranking' }, checked: true, disabled: false };
  const before = calls.length;
  await elements.preferences.onchange({ target: input });
  assert.equal(calls.length, before);
});
