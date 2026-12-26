import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { textAccentColor } from '../public/avatar-color.js';
import { playerAvatarContent, playerAvatars, playerLink } from '../public/ui.js';

test('name hashes are stable, normalized, Unicode-safe, and cover all six accents', () => {
  assert.equal(textAccentColor(' ＡＬＩＣＥ  Chen '), textAccentColor('alice chen'));
  assert.equal(textAccentColor('小明'), textAccentColor(' 小明 '));
  for (const [name, color] of [
    ['Alice', 'rose'],
    ['Bob', 'teal'],
    ['小明', 'purple'],
    ['🎉', 'amber'],
  ])
    assert.equal(textAccentColor(name), color, 'existing name mappings stay stable');
  const colors = new Set();
  for (let i = 0; i < 100; i++) colors.add(textAccentColor(`Player ${i}`));
  assert.deepEqual([...colors].sort(), ['amber', 'blue', 'green', 'purple', 'rose', 'teal']);
  assert.equal(textAccentColor(null), textAccentColor(''));
});

test('shared fallback avatars use the name color in groups and player links', () => {
  const player = { id: 'player-1', name: '小明' };
  for (const markup of [
    playerAvatarContent(player),
    playerAvatars([player], player.id),
    playerLink(player, { avatar: true }),
  ]) {
    const dom = new JSDOM(markup);
    const fallback = dom.window.document.querySelector('.avatar-fallback');
    assert.equal(fallback.dataset.avatarAccent, textAccentColor(player.name));
    assert.equal(fallback.textContent, '小');
    assert.equal(fallback.hasAttribute('data-accent'), false);
    dom.window.close();
  }
  assert.notEqual(textAccentColor('Alice'), textAccentColor('Bob'));
});

test('fallback initials remain escaped and photos retain their original rendering', () => {
  assert.match(playerAvatarContent({ name: '<script>' }), />&lt;<\/span>$/);
  assert.match(playerAvatarContent({ name: ' 🎉 Party' }), />🎉<\/span>$/);
  assert.match(playerAvatarContent({ name: '' }), />\?<\/span>$/);
  const photo = playerAvatarContent({ id: 'a/b', name: 'Alice', avatarVersion: 'v1' });
  assert.equal(photo, '<img src="/api/avatars/a%2Fb?v=v1" alt="" />');
  assert.doesNotMatch(photo, /avatar-fallback|data-avatar-accent/);
});
