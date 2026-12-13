import { escapeHtml as esc, playerTitle } from './ui.js';
import { comparePlayerNames } from './player-name.js';

export function chartSessionDetails(session, selectedPlayers, clickedPlayer, { amount }) {
  const participants = session.participants.slice().sort(comparePlayerNames);
  const hasOthers = participants.some((p) => !selectedPlayers.has(p.id));
  return `<section class="chart-details" aria-label="所選牌局成績" aria-live="polite">
    <div class="chart-details-heading"><h3>${esc(session.date)}</h3><a href="/sessions/${esc(session.id)}">${esc(session.title || '日常牌局')}</a><button type="button" data-chart-details-close>關閉</button></div>
    <p class="subtle">本局淨輸贏（點）</p>
    <dl id="chart-session-results">${participants
      .map(
        (p) =>
          `<div class="${p.id === clickedPlayer ? 'chart-selected-player' : ''}" ${selectedPlayers.has(p.id) ? '' : 'data-chart-other-result hidden'}><dt>${esc(p.name)}${playerTitle(p)}</dt><dd>${amount(p.points, false)}</dd></div>`,
      )
      .join('')}</dl>
    ${hasOthers ? '<button type="button" class="chart-expand-results" data-chart-expand aria-expanded="false" aria-controls="chart-session-results">顯示所有玩家成績</button>' : ''}
  </section>`;
}

export function toggleChartResults(button) {
  const expanded = button.getAttribute('aria-expanded') !== 'true';
  button.setAttribute('aria-expanded', String(expanded));
  button.textContent = expanded ? '只顯示已選玩家' : '顯示所有玩家成績';
  for (const row of button.closest('.chart-details').querySelectorAll('[data-chart-other-result]'))
    row.hidden = !expanded;
}
