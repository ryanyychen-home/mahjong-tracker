import { test } from 'node:test';
import assert from 'node:assert/strict';
import { playerTitle, playerLink } from '../public/ui.js';
import { renderPayments } from '../public/payments-ui.js';
import { chartPlayerSelector } from '../public/chart-players.js';
import { chartSessionDetails } from '../public/chart-details.js';
import { titleColors } from '../public/title-colors.js';

test('title rendering only accepts preset colors and defaults to lavender', () => {
  for (const [color] of titleColors) {
    assert.ok(
      playerTitle({ title: '雀神', title_color: color }).includes(`data-title-color="${color}"`),
    );
  }
  for (const color of [undefined, null, 'red', '" onclick="alert(1)']) {
    const html = playerTitle({ title: '雀神', title_color: color });
    assert.match(html, /data-title-color="lavender"/);
    assert.doesNotMatch(html, /onclick/);
  }
});

test('titles are optional, escaped, and included in player links and chart displays', () => {
  const player = { id: 'a', name: 'Alice', title: '<雀神&>' };
  assert.equal(playerTitle({ name: 'Bob' }), '');
  assert.equal(playerTitle({ title: '' }), '');
  const tag = playerTitle(player);
  assert.match(tag, /&lt;雀神&amp;&gt;/);
  assert.doesNotMatch(tag, /<雀神/);
  assert.ok(playerLink(player).includes(tag));
  assert.ok(
    chartPlayerSelector([player], new Set(['a']), { colors: ['red'], dash: () => '' }).includes(
      tag,
    ),
  );
  assert.ok(
    chartSessionDetails({ date: '2026-12-12', participants: [player] }, new Set(['a']), 'a', {
      amount: () => '0',
    }).includes(tag),
  );
});

test('payment balances, transfers and history hide custom titles and retain player names', () => {
  const players = [
    { id: 'a', name: 'Alice', title: '雀神', title_color: 'mint' },
    { id: 'b', name: 'Bob', title: '新人', title_color: 'sky' },
  ];
  const data = {
    players,
    balances: players.map((p) => ({ id: p.id, remainingMicros: '0' })),
    transfers: [{ payerId: 'a', payeeId: 'b', amountMicros: '1000000' }],
    records: [
      {
        id: 'r',
        payer_id: 'a',
        payee_id: 'b',
        amount_micros: '1000000',
        created_at: '2026-12-12 00:00:00',
      },
    ],
  };
  for (const view of ['balances', 'plan']) {
    const html = renderPayments(data, { playerId: 'a' }, { view });
    for (const p of players) {
      assert.ok(html.includes(p.name));
      assert.ok(!html.includes(`/players/${p.id}`));
      assert.ok(!html.includes(p.title));
    }
    assert.doesNotMatch(html, /class="player-title"/);
    if (view === 'balances') assert.match(html, /<small>你<\/small>/);
  }
});
