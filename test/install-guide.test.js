import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installGuide } from '../public/install-guide.js';
import { resolveRoute, isAppPath } from '../public/router.js';

test('Safari installation guide explains the address-bar menu before the iPhone share action', () => {
  const html = installGuide({ season: 'christmas' });
  assert.ok(html.indexOf('點網址左邊的選單圖示') < html.indexOf('選擇「分享」'));
  assert.ok(html.indexOf('選擇「分享」') < html.indexOf('選擇「加入主畫面」'));
  assert.match(html, /install-share-icon/);
  assert.equal((html.match(/<img /g) || []).length, 5);
  assert.ok(html.indexOf('先選擇桌面圖示') < html.indexOf('點網址左邊的選單圖示'));
  assert.doesNotMatch(html, /style=/);
  assert.match(html, /從主畫面圖示重新開啟/);
  assert.match(html, /16\.4/);
  assert.doesNotMatch(html, /Android|Chrome|Edge/);
  assert.equal(resolveRoute('/install').page, 'install');
  assert.equal(isAppPath('/install'), true);
  assert.match(installGuide({ back: '/sessions/x?a="<test>' }), /&quot;&lt;test&gt;/);
  assert.match(installGuide({ installed: true }), /你已從安裝的 App 開啟/);
});

test('default installation guide omits the seasonal icon selection step', () => {
  const html = installGuide({ season: 'default' });
  assert.doesNotMatch(html, /先選擇桌面圖示|app-icon-picker|聖誕/);
  assert.match(html, /加入主畫面/);
});

test('New Year installation guide describes only the active New Year icon choice', () => {
  const html = installGuide({ season: 'newyear' });
  assert.match(html, /「預設」或「新年」/);
  assert.match(html, /app-icon-picker_newyear/);
  assert.doesNotMatch(html, /聖誕/);
});
