import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { createApp } from '../src/server.js';
import { seasonConfig } from '../src/season.js';

test('season setting accepts Default, Christmas and New Year', () => {
  assert.equal(seasonConfig('default').mode, 'default');
  assert.equal(seasonConfig('christmas').mode, 'christmas');
  assert.equal(seasonConfig('newyear').mode, 'newyear');
  assert.throws(() => seasonConfig('automatic'), /APP_SEASON/);
});

test('one seasonal mode controls initial HTML, push artwork, and asset update identity', async (t) => {
  const versions = [];
  for (const mode of ['default', 'christmas', 'newyear']) {
    const { server, db } = createApp({
      dbPath: ':memory:',
      password: 'season-test-password',
      secure: false,
      season: mode,
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    t.after(() => {
      server.close();
      db.close();
    });
    const origin = `http://127.0.0.1:${server.address().port}`;
    const config = seasonConfig(mode);
    for (const path of ['/sessions', '/rankings', '/install']) {
      const response = await fetch(origin + path);
      assert.equal(response.status, 200);
      const html = await response.text();
      assert.ok(html.includes(`data-season="${mode}"`));
      assert.ok(html.includes(`src="${config.logo}"`));
      assert.ok(html.includes(`href="${config.logo}" as="image"`));
      assert.match(html, /as="font"[^>]*crossorigin/);
    }
    const css = await (await fetch(origin + '/style.css')).text();
    assert.match(css, /data:image\/svg\+xml,/);
    assert.doesNotMatch(css, /url\(['"]?\/christmas-[^)]*\.svg/);
    assert.doesNotMatch(css, /url\(['"]?\/mahjong-tiles-[^)]*\.svg/);
    assert.doesNotMatch(css, /url\(['"]?\/newyear-[^)]*\.svg/);
    const state = await (await fetch(origin + '/api/state')).json();
    versions.push(state.assetVersion);
    const worker = await (await fetch(origin + '/sw.js')).text();
    let push;
    let shown;
    let work;
    runInNewContext(worker, {
      URL,
      self: {
        addEventListener(name, fn) {
          if (name === 'push') push = fn;
        },
        registration: {
          showNotification: async (title, options) => {
            shown = options;
          },
        },
      },
    });
    push({
      data: { json: () => ({ title: 'Test' }) },
      waitUntil(promise) {
        work = promise;
      },
    });
    await work;
    assert.equal(shown.icon, config.notificationIcon);
    assert.equal((await fetch(origin + config.logo)).status, 200);
    assert.equal((await fetch(origin + config.notificationIcon)).status, 200);
    if (mode === 'default') assert.doesNotMatch(worker, /icon-192_christmas/);
  }
  assert.equal(new Set(versions).size, 3, 'Each seasonal mode has its own frontend asset identity');
});
