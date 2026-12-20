import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { announcementMarkdown, announcementExcerpt } from '../public/announcement-markdown.js';
import { announcementBanner } from '../public/announcements-ui.js';

const view = new JSDOM('').window;
function rendered(message) {
  const template = view.document.createElement('template');
  template.innerHTML = announcementMarkdown(message, view);
  return template.content;
}

test('Markdown supports labeled links, autolinks and formatting with safe new-tab navigation', () => {
  const content = rendered(
    '## 通知\n**排名** _變動_ ~~舊訊息~~\n\n- [安裝教學](/install)\n- https://example.com/help?q=1&lang=zh\n\n`literal <script>`',
  );
  assert.equal(content.querySelector('h2').textContent, '通知');
  assert.equal(content.querySelector('strong').textContent, '排名');
  assert.equal(content.querySelector('em').textContent, '變動');
  assert.equal(content.querySelectorAll('li').length, 2);
  assert.equal(content.querySelectorAll('a').length, 2);
  for (const link of content.querySelectorAll('a')) {
    assert.equal(link.target, '_blank');
    assert.equal(link.rel, 'noopener noreferrer');
  }
  assert.equal(content.querySelector('a').getAttribute('href'), '/install');
  assert.equal(content.querySelector('a').textContent, '安裝教學');
  assert.equal(announcementExcerpt('**通知**\n\n[安裝教學](/install)', view), '通知 安裝教學');
});

test('Markdown cannot inject executable HTML, unsafe links, tracking images or event handlers', () => {
  const content = rendered(
    '<script>alert(1)</script>\n<img src=x onerror=alert(1)>\n[bad](javascript:alert%281%29)\n[bad](data:text/html,test)\n![hidden](https://example.com/track.png)\n<a href="javascript:alert(1)" onclick="alert(1)">raw</a>',
  );
  assert.equal(content.querySelectorAll('script,img,iframe,svg,style,input').length, 0);
  assert.equal(content.querySelectorAll('a').length, 0);
  assert.match(content.textContent, /<script>/);
  assert.match(content.textContent, /hidden/);
});

test('collapsed announcement uses readable text; expanded announcement renders the same safe Markdown as preview', () => {
  globalThis.window = view;
  const announcement = { id: 'format-test', message: '**新通知** [安裝教學](/install)' };
  const collapsed = announcementBanner(announcement, null);
  assert.doesNotMatch(collapsed, /\*\*|\]\(/);
  assert.match(collapsed, /新通知 安裝教學/);
  assert.doesNotMatch(collapsed, /<a /);
  const expanded = announcementBanner(announcement, null, { expanded: true });
  assert.match(expanded, /<strong>新通知<\/strong>/);
  assert.match(
    expanded,
    /<a href="\/install" target="_blank" rel="noopener noreferrer">安裝教學<\/a>/,
  );
});
