import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { mountPushSettings } from '../public/push-settings.js';

test('push opt-in requests permission from the click and binds only the selected player', async (t) => {
  const calls = [],
    elements = Object.fromEntries(
      ['status', 'toggle', 'test'].map((key) => [
        key,
        { hidden: true, textContent: '', disabled: false },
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
  const api = async (path, body) => {
    calls.push({ path, body });
    return { available: true, deviceEnabled: false, publicKey: 'public' };
  };
  await mountPushSettings(
    { isConnected: true, querySelector: (selector) => elements[selector.match(/push-(\w+)/)[1]] },
    { api, playerId: 'selected' },
  );
  assert.equal(
    calls.some((c) => c === 'permission'),
    false,
  );
  const click = elements.toggle.onclick();
  assert.equal(calls.at(-1), 'permission');
  await click;
  assert.deepEqual(calls.find((c) => c.path === 'notifications/subscribe').body, {
    playerId: 'selected',
    subscription: { endpoint: 'subscription' },
  });
  assert.equal(elements.toggle.textContent, '關閉');
  await elements.toggle.onclick();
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
