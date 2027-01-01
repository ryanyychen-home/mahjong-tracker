import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {
  resolveRoute,
  isAppPath,
  legacyDestination,
  profileReturn,
  profileNavigationState,
  sessionReturn,
} from '../public/router.js';
import { createApp } from '../src/server.js';

test('profile and session navigation retraces each view and restores its original ranking or session context', () => {
  for (const source of ['/rankings#max-loss:asc', '/sessions/session-1#games', '/payments#plan']) {
    const first = profileNavigationState(source, '/players/player-1');
    assert.deepEqual(first, { profileSource: source, profileParentState: {} });
    const second = profileNavigationState('/players/player-1', '/players/player-2', first);
    assert.deepEqual(second, { profileSource: '/players/player-1', profileParentState: first });
    const own = profileNavigationState('/players/player-2', '/rankings#profile', second);
    assert.deepEqual(profileNavigationState('/rankings#profile', '/players/player-2', own), second);
    assert.deepEqual(
      profileNavigationState('/players/player-2', '/players/player-1', second),
      first,
    );
    assert.deepEqual(profileNavigationState('/players/player-1', source, first), {});
    const details = profileNavigationState('/rankings#profile', '/sessions/session-2', own);
    assert.equal(sessionReturn(details.sessionSource).href, '/rankings#profile');
    assert.deepEqual(
      profileNavigationState('/sessions/session-2', '/rankings#profile', details),
      own,
    );
  }
  assert.deepEqual(profileNavigationState('/players/player-1', '/rankings#profile'), {
    profileSource: '/players/player-1',
    profileParentState: {},
  });
  for (const value of [undefined, 'https://example.com'])
    assert.equal(sessionReturn(value).href, '/sessions');
  const ranking = '/rankings#game-max-loss:asc';
  const fromRanking = profileNavigationState(ranking, '/sessions/s');
  assert.equal(sessionReturn(fromRanking.sessionSource).href, ranking);
  assert.deepEqual(profileNavigationState('/sessions/s', ranking, fromRanking), {});
});

test('profile return preserves app pages and selected tabs, with a lobby fallback', () => {
  assert.deepEqual(profileReturn('/payments#plan'), {
    href: '/payments#plan',
    label: '返回帳本',
  });
  assert.deepEqual(profileReturn('/rankings#average'), {
    href: '/rankings#average',
    label: '返回排行榜',
  });
  assert.equal(profileReturn('/sessions/session-1').label, '返回牌局');
  assert.equal(profileReturn('/players/player-1').label, '返回玩家頁面');
  for (const source of [undefined, null, 'https://example.com', '//example.com', '/missing'])
    assert.deepEqual(profileReturn(source), { href: '/sessions', label: '返回牌局大廳' });
});

test('SPA routes distinguish session and ranking pages and preserve old hash links', () => {
  assert.deepEqual(resolveRoute('/sessions'), { page: 'sessions', section: 'sessions' });
  assert.equal(resolveRoute('/sessions/').page, 'sessions');
  assert.deepEqual(resolveRoute('/rankings'), { page: 'rankings', section: 'rankings' });
  assert.deepEqual(resolveRoute('/payments'), { page: 'payments', section: 'payments' });
  assert.deepEqual(resolveRoute('/sessions/legacy-2026-10-22'), {
    page: 'session',
    section: 'sessions',
    id: 'legacy-2026-10-22',
  });
  assert.deepEqual(resolveRoute('/players/player-1'), {
    page: 'player',
    section: 'rankings',
    id: 'player-1',
  });
  for (const path of [
    '/style.css',
    '/api/state',
    '/sessions/one/two',
    '/missing',
    '/sessions/%2e%2e',
  ]) {
    assert.equal(isAppPath(path), false);
  }
  assert.equal(legacyDestination('#home'), '/sessions');
  assert.equal(legacyDestination('#rankings'), '/rankings');
  assert.equal(legacyDestination('#trend'), '/rankings#trend');
  assert.equal(legacyDestination('#session/legacy-2026-10-22'), '/sessions/legacy-2026-10-22');
  assert.equal(legacyDestination('#player/player-1'), '/players/player-1');
  assert.equal(legacyDestination('#invalid'), null);
});

test('direct navigation and refresh serve the SPA shell without masking missing assets or APIs', async (t) => {
  const { server, db } = createApp({
    dbPath: ':memory:',
    password: 'spa-router-test-password',
    secure: false,
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    server.close();
    db.close();
  });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const robots = await fetch(origin + '/robots.txt');
  assert.equal(robots.status, 200);
  assert.match(robots.headers.get('content-type'), /^text\/plain; charset=utf-8$/);
  assert.equal((await robots.text()).replaceAll('\r\n', '\n'), 'User-agent: *\nDisallow: /\n');
  for (const path of [
    '/',
    '/sessions',
    '/sessions/',
    '/rankings',
    '/payments',
    '/profile',
    '/install',
    '/sessions/legacy-2026-10-22',
    '/players/player-1',
  ]) {
    const response = await fetch(origin + path);
    assert.equal(response.status, 200, path);
    assert.match(response.headers.get('content-type'), /text\/html/);
    const html = await response.text();
    assert.match(html, /Pei了U來 麻將館/);
    assert.match(html, /class="header-settings"[\s\S]*?data-open-settings/);
    assert.doesNotMatch(html, /data-refresh-app/);
    const main = html.split('<main id="app">')[1].split('</main>')[0];
    assert.match(main, /<nav class="tabs" aria-label="主要導覽" inert>/);
    assert.equal((main.match(/<a\s/g) || []).length, 4);
    assert.ok(main.indexOf('</nav>') < main.indexOf('class="page-loading"'));
    for (const label of ['牌局大廳', '排行與走勢', '帳本', '個人']) assert.ok(main.includes(label));
    assert.match(html, /class="skeleton-bar/);
    assert.match(html, /role="status" aria-busy="true"/);
    assert.doesNotMatch(html, /<!--initial-loading-->|<p>正在載入/);
    if (path === '/payments') assert.match(html, /skeleton-payment-summary/);
    if (path === '/players/player-1' || path === '/profile') assert.match(html, /skeleton-profile/);
  }
  for (const path of ['/missing.js', '/api/missing', '/unknown-page', '/vendor', '/vendor/']) {
    const response = await fetch(origin + path);
    assert.equal(response.status, 404, path);
    assert.doesNotMatch(response.headers.get('content-type') || '', /text\/html/);
    assert.equal(response.headers.get('cache-control'), 'no-store');
  }
  for (const path of ['/vendor/marked.js', '/vendor/dompurify.js']) {
    const response = await fetch(origin + path);
    assert.equal(response.status, 200, path);
    assert.match(response.headers.get('content-type'), /javascript/);
  }
  const module = await fetch(origin + '/router.js');
  assert.equal(module.status, 200);
  assert.match(module.headers.get('content-type'), /javascript/);
  // Link-preview crawlers must see metadata and the raster image without JavaScript or login.
  const crawler = await fetch(origin + '/', {
    headers: { 'User-Agent': 'facebookexternalhit/1.1' },
  });
  assert.equal(crawler.status, 200);
  const html = await crawler.text();
  const appVersion = html.match(/src="\/app\.js\?v=([a-f0-9]{16})"/)?.[1];
  const state = await fetch(origin + '/api/state');
  assert.ok(appVersion);
  assert.equal((await state.json()).assetVersion, appVersion);
  assert.equal(state.headers.get('cache-control'), 'no-store');
  const css = await (await fetch(origin + '/style.css')).text();
  const fontPath = css.match(/\/Huninn-Regular\.[a-f0-9]{16}\.woff2(?:\?v=\d+)?/)?.[0];
  assert.ok(fontPath);
  const font = await fetch(origin + fontPath);
  assert.equal(font.headers.get('content-type'), 'font/woff2');
  assert.equal(font.headers.get('cache-control'), 'public, max-age=31536000, immutable');
  const fontBytes = Buffer.from(await font.arrayBuffer());
  assert.equal(fontBytes.subarray(0, 4).toString(), 'wOF2');
  assert.match(html, /property="og:title" content="Pei了U來 麻將館"/);
  assert.match(html, /property="og:description"/);
  assert.match(html, /property="og:url" content="https:\/\/mahjong.uuchen.dev\/"/);
  const imageUrl = html.match(/property="og:image" content="([^"]+)"/)[1];
  assert.equal(new URL(imageUrl).origin, 'https://mahjong.uuchen.dev');
  const image = await fetch(origin + new URL(imageUrl).pathname);
  assert.equal(image.status, 200);
  assert.equal(image.headers.get('content-type'), 'image/png');
  const png = Buffer.from(await image.arrayBuffer());
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.equal(png.readUInt32BE(16), 1200);
  assert.equal(png.readUInt32BE(20), 630);
  assert.match(html, /rel="apple-touch-icon"\s+sizes="180x180"\s+href="\/apple-touch-icon-v2.png"/);
  for (const [, href] of html.matchAll(/<link rel="icon"[^>]*href="([^"]+)"/g)) {
    const favicon = await fetch(origin + href);
    assert.equal(favicon.status, 200, href);
    if (href.endsWith('.ico')) {
      const bytes = Buffer.from(await favicon.arrayBuffer());
      assert.equal(bytes.readUInt16LE(2), 1);
      assert.equal(bytes.readUInt16LE(4), 3);
    }
  }
  const icon = await fetch(origin + '/apple-touch-icon-v2_christmas.png');
  assert.equal(icon.status, 200);
  assert.equal(icon.headers.get('content-type'), 'image/png');
  const iconPng = Buffer.from(await icon.arrayBuffer());
  assert.equal(iconPng.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.equal(iconPng.readUInt32BE(16), 180);
  assert.equal(iconPng.readUInt32BE(20), 180);
  assert.equal(iconPng[25], 2, 'Apple icon uses RGB without transparency');
  const originalIcon = await fetch(origin + '/apple-touch-icon-v2.png');
  assert.equal(originalIcon.headers.get('cache-control'), 'public, max-age=86400');
  const originalPng = Buffer.from(await originalIcon.arrayBuffer());
  const fallbackIcon = await fetch(origin + '/apple-touch-icon.png');
  assert.equal(fallbackIcon.status, 200);
  assert.deepEqual(Buffer.from(await fallbackIcon.arrayBuffer()), originalPng);
  assert.notDeepEqual(iconPng, originalPng);
  for (const name of [
    'app-icon-picker',
    'safari-page-menu',
    'safari-share',
    'safari-add-home',
    'safari-confirm',
  ]) {
    const image = await fetch(origin + `/install/${name}.webp`);
    assert.equal(image.status, 200);
    assert.equal(image.headers.get('content-type'), 'image/webp');
    const metadata = await sharp(Buffer.from(await image.arrayBuffer())).metadata();
    assert.ok(metadata.width > 0 && metadata.height > 0);
  }
  const manifest = await (await fetch(origin + '/manifest.webmanifest')).json();
  assert.equal(manifest.id, '/');
  assert.equal(manifest.start_url, '/sessions');
  assert.equal(manifest.name, 'Pei了U來 麻將館');
  assert.equal(manifest.icons.length, 4);
  assert.ok(manifest.icons.every((entry) => !entry.src.includes('_christmas')));
  const seasonalManifest = await (await fetch(origin + '/manifest_christmas.webmanifest')).json();
  assert.equal(seasonalManifest.id, manifest.id);
  assert.equal(seasonalManifest.start_url, manifest.start_url);
  assert.equal(seasonalManifest.icons.length, 4);
  assert.ok(seasonalManifest.icons.every((entry) => entry.src.includes('_christmas')));
  for (const entry of [...manifest.icons, ...seasonalManifest.icons]) {
    const response = await fetch(origin + entry.src);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'image/png');
    const png = Buffer.from(await response.arrayBuffer());
    assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, entry.sizes);
    if (entry.purpose === 'maskable') assert.equal(png[25], 2, 'Maskable icon is opaque RGB');
  }
  for (const size of [16, 32, 64]) {
    const path = `/favicon-${size}_christmas.png?v=2`;
    assert.ok(html.includes(`href="/favicon-${size}.png"`));
    const response = await fetch(origin + path);
    assert.equal(response.status, 200);
    const bytes = Buffer.from(await response.arrayBuffer());
    const image = sharp(bytes);
    assert.equal(
      (await image.stats()).isOpaque,
      false,
      'Favicon corners must be transparent, not a square opaque background',
    );
    const { data, info } = await image.raw().toBuffer({ resolveWithObject: true });
    assert.equal(info.width, size);
    assert.equal(info.height, size);
    assert.equal(info.channels, 4);
    for (const [x, y] of [
      [0, 0],
      [size - 1, 0],
      [0, size - 1],
      [size - 1, size - 1],
    ])
      assert.ok(
        data[(y * size + x) * 4 + 3] < 64,
        'Rounded favicon corner stays nearly transparent after downsampling',
      );
  }
  for (const name of [
    'logo_christmas.png',
    'favicon-16_christmas.png',
    'favicon-32_christmas.png',
    'favicon-64_christmas.png',
    'icon-192_christmas.png',
    'icon-512_christmas.png',
    'apple-touch-icon-v2_christmas.png',
    'apple-touch-icon_christmas.png',
  ]) {
    const bytes = Buffer.from(await (await fetch(origin + '/' + name + '?v=2')).arrayBuffer());
    const { data, info } = await sharp(bytes).raw().toBuffer({ resolveWithObject: true });
    const i = ((info.height - 1) * info.width + Math.floor(info.width / 2)) * info.channels;
    assert.ok(
      data[i + 2] > data[i] + 30,
      `${name} has a blue base flush to the bottom, with no cream stripe`,
    );
  }
  const ico = await fetch(origin + '/favicon_christmas.ico');
  assert.equal(ico.status, 200);
  assert.equal(ico.headers.get('content-type'), 'image/x-icon');
  const icoBytes = Buffer.from(await ico.arrayBuffer());
  assert.equal(icoBytes.readUInt16LE(2), 1);
  assert.equal(icoBytes.readUInt16LE(4), 3);
  for (const [index, size] of [16, 32, 64].entries()) {
    const entry = 6 + index * 16;
    assert.equal(icoBytes[entry], size);
    const length = icoBytes.readUInt32LE(entry + 8);
    const offset = icoBytes.readUInt32LE(entry + 12);
    const png = icoBytes.subarray(offset, offset + length);
    assert.equal(
      (await sharp(png).stats()).isOpaque,
      false,
      'ICO must retain rounded transparency',
    );
  }
  assert.match(html, /data-season="christmas"/);
  for (const theme of ['light', 'dark']) {
    const response = await fetch(origin + `/christmas-${theme}.svg`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'image/svg+xml');
  }
});

test('personal results are a top-level destination and keep contextual back navigation', () => {
  assert.deepEqual(resolveRoute('/profile'), { page: 'profile', section: 'profile' });
  assert.equal(isAppPath('/profile'), true);
  const state = profileNavigationState('/profile', '/players/other');
  assert.equal(profileReturn(state.profileSource).label, '返回個人戰績');
  assert.equal(sessionReturn('/profile').href, '/profile');
  assert.equal(profileNavigationState('/profile', '/sessions/example').sessionSource, '/profile');
});
