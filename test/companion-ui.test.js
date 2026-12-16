import { test } from 'node:test';
import assert from 'node:assert/strict';
import { companionRolePreview, currentStreakMarkup } from '../public/ui.js';

test('reverse relationship previews show three names and an overflow action only when needed', () => {
  const records = Array.from({ length: 5 }, (_, i) => ({
    player: { id: `p${i}`, name: `Player ${i}` },
  }));
  const html = companionRolePreview('owner', 'blessing', records);
  assert.equal((html.match(/class="player-link"/g) || []).length, 3);
  assert.match(html, /＋2 位/);
  assert.match(html, /data-companion-reverse="true"/);
  assert.match(html, /data-companion-player="owner"/);
  assert.match(html, /data-companion-category="blessing"/);
  assert.doesNotMatch(html, /Player 3|Player 4/);
  assert.doesNotMatch(
    companionRolePreview('owner', 'frequent', records.slice(0, 3)),
    /companion-more/,
  );
  assert.match(companionRolePreview('owner', 'nemesis', []), /尚無紀錄/);
});

test('current streaks show zero instead of unavailable when neither direction applies', () => {
  assert.equal(currentStreakMarkup(0), '<span class="muted">0</span>');
  assert.match(currentStreakMarkup(3), /positive.*勝3/);
  assert.match(currentStreakMarkup(-2), /negative.*輸2/);
});
