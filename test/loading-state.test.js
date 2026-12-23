import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pageLoadingPlaceholder } from '../public/loading-state.js';

test('ranking placeholders expose a single loading announcement and hide decorative rows', () => {
  const html = pageLoadingPlaceholder({ page: 'rankings' }, '#total', false, 123);
  assert.match(html, /role="status" aria-busy="true"/);
  assert.match(html, /aria-hidden="true"/);
  assert.match(html, /data-loading-start="123"/);
  assert.equal((html.match(/class="skeleton-list-row"/g) || []).length, 6);
  assert.match(html, /skeleton-tabs/);
  assert.doesNotMatch(html, /<button|<a |<input/);
});

test('profile and trend placeholders follow their layout', () => {
  for (const route of [{ page: 'player' }, { page: 'rankings' }]) {
    const html = pageLoadingPlaceholder(route, '#profile', true);
    assert.match(html, /skeleton-profile/);
    assert.match(html, /skeleton-records/);
    assert.doesNotMatch(html, /skeleton-tabs|skeleton-list-row/);
  }
  assert.match(pageLoadingPlaceholder({ page: 'rankings' }, '#trend'), /skeleton-chart/);
  assert.equal(pageLoadingPlaceholder({ page: 'not-found' }), null);
});

test('session lobby, session detail and payments each receive shaped loading placeholders', () => {
  const layouts = {
    sessions: 'skeleton-session-cards',
    session: 'skeleton-session-detail',
    payments: 'skeleton-payment-summary',
  };
  for (const [page, marker] of Object.entries(layouts)) {
    const html = pageLoadingPlaceholder({ page });
    assert.match(html, new RegExp(marker));
    assert.match(html, /role="status" aria-busy="true"/);
    assert.doesNotMatch(html, /<button|<a |<input/);
  }
});

test('page-level loading tabs reserve the same docking row as the loaded tabs', () => {
  for (const page of ['rankings', 'payments', 'session']) {
    const html = pageLoadingPlaceholder({ page });
    assert.match(html, /class="skeleton-tabs" data-page-subtabs/);
    assert.equal((html.match(/data-page-subtabs/g) || []).length, 1);
  }
  for (const page of ['sessions', 'profile', 'player'])
    assert.doesNotMatch(pageLoadingPlaceholder({ page }), /data-page-subtabs/);
});
