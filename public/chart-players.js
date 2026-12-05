import { escapeHtml as esc } from './ui.js';
import { playerNameKey } from './player-name.js';

export function chartPlayerOptions(
  players,
  selected,
  { query = '', colors, dash, expanded = false },
) {
  const key = playerNameKey(query);
  const matches = players
    .map((player, index) => ({ player, index }))
    .filter(({ player }) =>
      key ? playerNameKey(player.name).includes(key) : selected.has(player.id),
    );
  const visible = key || expanded ? matches : matches.slice(0, 6);
  return `<div class="legend">${visible
    .map(
      ({ player: p, index: i }) => `<label class="legend-player" title="${esc(p.name)}">
    <span class="chart-choice"><input type="checkbox" data-chart="${esc(p.id)}" aria-label="${esc(p.name)}" ${selected.has(p.id) ? 'checked' : ''}/><svg viewBox="0 0 18 18" aria-hidden="true"><path d="m4 9 3 3 7-7"/></svg></span>
    <svg class="legend-line" viewBox="0 0 40 12" aria-hidden="true"><line x1="1" x2="39" y1="6" y2="6" stroke="${colors[i % colors.length]}" stroke-width="2.5" stroke-linecap="round" stroke-dasharray="${dash(i)}"/><circle cx="20" cy="6" r="2.5" fill="${colors[i % colors.length]}"/></svg>
    <span class="legend-name">${esc(p.name)}</span><span class="legend-number">· ${i + 1}</span>
  </label>`,
    )
    .join('')}</div>
  ${key && !matches.length ? '<p class="subtle">找不到符合的玩家。</p>' : ''}
  ${!key && matches.length > 6 ? `<button type="button" class="chart-selected-expand" data-chart-selected-expand aria-expanded="${expanded}">${expanded ? '收合已選玩家' : `顯示其餘已選玩家（${matches.length - 6}）`}</button>` : ''}`;
}

export function chartPlayerSelector(players, selected, options) {
  const count = players.filter((p) => selected.has(p.id)).length;
  return `<div class="chart-player-selector">
    <label class="sr-only" for="chart-player-search">搜尋玩家</label><input id="chart-player-search" data-chart-search type="search" placeholder="搜尋玩家" autocomplete="off" value="${esc(options.query || '')}"/>
    <div class="chart-selector-tools"><label><span class="chart-choice"><input type="checkbox" data-chart-all aria-label="全選玩家" ${players.length && count === players.length ? 'checked' : ''} ${players.length ? '' : 'disabled'}/><svg viewBox="0 0 18 18" aria-hidden="true"><path class="all-check" d="m4 9 3 3 7-7"/><path class="all-mixed" d="M4 9h10"/></svg></span>全選</label><span>已選 ${count} 人</span></div>
    <div data-chart-options>${chartPlayerOptions(players, selected, options)}</div>
  </div>`;
}
