import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const implementation = source.slice(
  source.indexOf('async function refreshApp() {'),
  source.indexOf('enablePullToRefresh(document, window, refreshApp);'),
);
function fixture(blocked = false) {
  const calls = [];
  let finish;
  const backend = new Promise((resolve) => {
    finish = resolve;
  });
  const show = () => calls.push('greeting');
  const refresh = runInNewContext(`${implementation}; refreshApp`, {
    refreshingApp: false,
    pageLoading: false,
    refreshBlocked: () => blocked,
    toast: () => calls.push('blocked'),
    christmasGreeting: { show },
    seasonalGreeting: { show },
    $: () => null,
    document: { activeElement: null, body: {} },
    refresh: (options) => {
      calls.push(options.manual ? 'refresh' : 'wrong refresh');
      return backend;
    },
  });
  return { refresh, calls, finish };
}

test('the shared manual refresh entry point replays the greeting before the backend responds', async () => {
  const f = fixture();
  const pending = f.refresh();
  assert.deepEqual(f.calls, ['greeting', 'refresh']);
  await f.refresh();
  assert.deepEqual(f.calls, ['greeting', 'refresh'], 'in-flight refresh does not replay twice');
  f.finish();
  await pending;
  const next = f.refresh();
  assert.deepEqual(f.calls, ['greeting', 'refresh', 'greeting', 'refresh']);
  await next;
});

test('blocked manual refresh does not start a greeting or fetch', async () => {
  const f = fixture(true);
  await f.refresh();
  assert.deepEqual(f.calls, ['blocked']);
});
