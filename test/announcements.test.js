import { JSDOM } from 'jsdom';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../src/server.js';
import {
  announcementBanner,
  announcementMessage,
  announcementDismissal,
  fitAnnouncementScroll,
} from '../public/announcements-ui.js';

globalThis.window = new JSDOM('').window;

async function fixture(t, push = null) {
  const app = createApp({
    dbPath: ':memory:',
    password: 'announcement-test-password',
    secure: false,
    push,
  });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  t.after(() => {
    app.notifications.stop();
    app.server.close();
    app.db.close();
  });
  const base = `http://127.0.0.1:${app.server.address().port}/api/`;
  function client() {
    let cookie = '';
    return async (path, body, expected = 200) => {
      const response = await fetch(base + path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { cookie, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      cookie = response.headers.get('set-cookie')?.split(';')[0] || cookie;
      const data = await response.json();
      assert.ok(
        [expected].flat().includes(response.status),
        `${path}: ${response.status} ${JSON.stringify(data)}`,
      );
      return { ...data, httpStatus: response.status };
    };
  }
  const admin = client(),
    visitor = client();
  await admin('admin/login', { password: 'announcement-test-password' });
  return { ...app, admin, visitor, client };
}
const publish = (message, previous = null, sendPush = false) => ({
  message,
  previousId: previous?.id || null,
  previousVersion: previous?.version || 0,
  sendPush,
});

test('one public announcement can be published, edited, replaced and removed only by admins', async (t) => {
  const f = await fixture(t);
  assert.equal((await f.visitor('state')).announcement, null);
  await f.visitor('announcements', publish('No'), 403);
  let a = (await f.admin('announcements', publish('Hello\r\nEveryone'))).announcement;
  assert.equal(a.message, 'Hello\nEveryone');
  assert.equal(a.version, 1);
  assert.deepEqual((await f.visitor('state')).announcement, a);
  assert.deepEqual(Object.keys(a).sort(), ['id', 'message', 'version']);
  await f.visitor(`announcements/${a.id}/update`, { message: 'No', version: a.version }, 403);
  await f.visitor(`announcements/${a.id}/remove`, { version: a.version }, 403);
  await f.admin(`announcements/${a.id}/update`, { message: 'No', version: a.version - 1 }, 409);
  const updated = (
    await f.admin(`announcements/${a.id}/update`, { message: 'Updated', version: a.version })
  ).announcement;
  assert.equal(updated.id, a.id);
  assert.equal(updated.version, 2);
  await f.admin('announcements', publish('Stale', a), 409);
  await f.admin(`announcements/${a.id}/remove`, { version: a.version }, 409);
  a = (await f.admin('announcements', publish('Replacement', updated))).announcement;
  assert.notEqual(a.id, updated.id);
  assert.equal(a.version, 1);
  assert.equal(f.db.prepare('SELECT count(*) AS n FROM announcements WHERE active=1').get().n, 1);
  await f.admin(
    `announcements/${updated.id}/update`,
    { message: 'Old', version: updated.version },
    409,
  );
  await f.admin(`announcements/${a.id}/remove`, { version: a.version });
  assert.equal((await f.visitor('state')).announcement, null);
  await f.admin(`announcements/${a.id}/update`, { message: 'Removed', version: a.version }, 409);
});

test('announcement validation and concurrent admins preserve the existing active post', async (t) => {
  const f = await fixture(t);
  for (const message of ['', '   ', 'x'.repeat(501), null, 'A\0B'])
    await f.admin('announcements', publish(message), 400);
  await f.admin('announcements', { ...publish('Bad flag'), sendPush: 'true' }, 400);
  let a = (await f.admin('announcements', publish('Original'))).announcement;
  await f.admin('announcements', publish('Push unavailable', a, true), 503);
  assert.deepEqual((await f.visitor('state')).announcement, a);
  const responses = await Promise.all([
    f.admin(`announcements/${a.id}/update`, { message: 'A', version: a.version }, [200, 409]),
    f.admin(`announcements/${a.id}/update`, { message: 'B', version: a.version }, [200, 409]),
  ]);
  assert.deepEqual(responses.map((r) => r.httpStatus).sort(), [200, 409]);
  a = (await f.visitor('state')).announcement;
  assert.equal(a.version, 2);
  await f.admin(
    `announcements/${a.id}/update`,
    { message: 'No resend', version: a.version, sendPush: true },
    400,
  );
  assert.deepEqual((await f.visitor('state')).announcement, a);
});

test('announcement push is opt-in for the admin, respects player preferences, and never resends on editing', async (t) => {
  const sent = [];
  const f = await fixture(t, {
    publicKey: 'public',
    origin: 'https://mahjong.example',
    send: async (s, p) => sent.push({ device: s.endpoint.split('/').at(-1), ...p }),
  });
  const users = [];
  for (const name of ['Alice', 'Bob']) {
    const call = f.client();
    await call('players', { name });
    const id = (await call('state')).playerId;
    await call('notifications/subscribe', {
      playerId: id,
      subscription: {
        endpoint: `https://fcm.googleapis.com/fcm/send/${name}`,
        keys: { p256dh: 'A'.repeat(87), auth: 'A'.repeat(22) },
      },
    });
    users.push({ call, id });
  }
  await users[1].call('notifications/preferences', {
    playerId: users[1].id,
    category: 'announcements',
    enabled: false,
  });
  let a = (await f.admin('announcements', publish('In-app only'))).announcement;
  await f.notifications.flush();
  assert.equal(sent.length, 0);
  const text = '😀'.repeat(250);
  a = (await f.admin('announcements', publish(text, a, true))).announcement;
  await f.notifications.flush();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].device, 'Alice');
  assert.equal(sent[0].title, '管理員公告');
  assert.equal(Array.from(sent[0].body).length, 121);
  assert.equal(sent[0].url, `https://mahjong.example/sessions#announcement-${a.id}`);
  assert.deepEqual((await users[1].call('state')).announcement, a); // Push opt-out does not hide in-app content.
  a = (await f.admin(`announcements/${a.id}/update`, { message: 'Edited', version: a.version }))
    .announcement;
  await f.notifications.flush();
  assert.equal(sent.length, 1);
  await f.admin(`announcements/${a.id}/remove`, { version: a.version });
  await f.notifications.flush();
  assert.equal(sent.length, 1);
});

test('dismissal is local, persists across reloads, survives edits and does not hide replacement posts', () => {
  const memory = new Map();
  const storage = {
    getItem: (key) => memory.get(key) || null,
    setItem: (key, value) => memory.set(key, value),
  };
  const dismissal = announcementDismissal(() => storage),
    a = { id: 'one', version: 1, message: 'Hello' };
  assert.match(announcementBanner(a, dismissal.get()), /不再顯示/);
  dismissal.dismiss(a.id);
  assert.equal(announcementBanner(a, dismissal.get()), '');
  assert.equal(announcementBanner({ ...a, version: 2, message: 'Edited' }, dismissal.get()), '');
  const reload = announcementDismissal(() => storage);
  assert.equal(announcementBanner(a, reload.get()), '');
  assert.match(announcementBanner({ ...a, id: 'two' }, reload.get()), /Hello/);
  const otherDevice = announcementDismissal(() => ({ getItem: () => null }));
  assert.match(announcementBanner(a, otherDevice.get()), /Hello/);
  const blocked = announcementDismissal(() => {
    throw new Error('Storage blocked');
  });
  blocked.dismiss('one');
  assert.equal(announcementBanner(a, blocked.get()), '');
  assert.equal(announcementBanner(null, null), '');
  for (const markup of [
    announcementBanner({ id: 'x', message: '<script>alert(1)</script> & hello' }, null),
    announcementMessage('<img src=x onerror=alert(1)>'),
  ]) {
    assert.doesNotMatch(markup, /<script|<img/);
    assert.match(markup, /&lt;/);
  }
});

test('announcement migration preserves existing notification settings', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'announcement-migration-'));
  let app;
  t.after(() => {
    app?.db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const path = join(dir, 'db.sqlite'),
    db = new DatabaseSync(path);
  db.exec('CREATE TABLE migrations(name TEXT PRIMARY KEY)');
  const migrationDir = new URL('../migrations/', import.meta.url);
  for (const file of readdirSync(migrationDir)
    .filter((f) => /^\d+.*\.sql$/.test(f) && f < '016')
    .sort()) {
    db.exec(readFileSync(new URL(file, migrationDir), 'utf8'));
    db.prepare('INSERT INTO migrations VALUES (?)').run(file.slice(0, -4));
  }
  db.exec(
    "INSERT INTO players(id,name) VALUES('player','Player'); INSERT INTO notification_categories VALUES('player','results',0)",
  );
  db.close();
  app = createApp({ dbPath: path, password: 'announcement-test-password', push: null });
  const device = { player_id: 'player' };
  assert.equal(app.notifications.settings(device).categories.results, false);
  assert.equal(app.notifications.settings(device).categories.announcements, true);
  app.notifications.preference(device, 'announcements', false);
  assert.equal(app.notifications.settings(device).categories.announcements, false);
});

test('announcement disclosure expands inline and removes the scrolling preview', () => {
  const a = { id: 'one', message: 'First line\nSecond <line>' };
  const collapsed = announcementBanner(a, null);
  assert.match(collapsed, /aria-expanded="false"/);
  assert.match(collapsed, /class="announcement-full-message" hidden/);
  assert.match(collapsed, /class="announcement-scroll-copy" aria-hidden="true"/);
  const expanded = announcementBanner(a, null, { expanded: true });
  assert.match(expanded, /aria-expanded="true"/);
  assert.match(expanded, /First line<br>Second &lt;line&gt;/);
  assert.doesNotMatch(
    expanded,
    /announcement-scroll-track|aria-haspopup|<dialog|class="announcement-full-message" hidden/,
  );
});

test('announcement scroll runs only for overflow and stops for wider layouts or reduced motion', () => {
  const classes = new Set(),
    properties = new Map();
  let width = 500;
  const track = {},
    text = { getBoundingClientRect: () => ({ width }) };
  const viewport = {
    clientWidth: 200,
    querySelector: (s) => (s === '.announcement-scroll-track' ? track : text),
    classList: {
      toggle(key, on) {
        if (on) classes.add(key);
        else classes.delete(key);
      },
    },
    style: {
      setProperty: (key, value) => properties.set(key, value),
      removeProperty: (key) => properties.delete(key),
    },
  };
  const options = { readStyle: () => ({ columnGap: '32px' }) };
  fitAnnouncementScroll(viewport, options);
  assert.equal(classes.has('is-overflowing'), true);
  assert.equal(properties.get('--announcement-travel'), '532px');
  viewport.clientWidth = 600;
  fitAnnouncementScroll(viewport, options);
  assert.equal(classes.has('is-overflowing'), false);
  assert.equal(properties.size, 0);
  viewport.clientWidth = 100;
  fitAnnouncementScroll(viewport, { ...options, reduceMotion: true });
  assert.equal(classes.has('is-overflowing'), false);
  viewport.clientWidth = 0;
  fitAnnouncementScroll(viewport, options);
  assert.equal(classes.has('is-overflowing'), false);
  width = 50;
  viewport.clientWidth = 100;
  fitAnnouncementScroll(viewport, options);
  assert.equal(classes.has('is-overflowing'), false);
});
