import { escapeHtml as esc, pencilIcon } from './ui.js';

export const gameRangeLabel = (entry) =>
  entry.start_game === entry.end_game
    ? `第 ${entry.start_game} 將`
    : `第 ${entry.start_game}–${entry.end_game} 將`;

export function nextGameEntry(s, p) {
  let start = p.joined_game || 1;
  for (const entry of p.entries || []) {
    if (entry.start_game > start) break;
    start = Math.max(start, entry.end_game + 1);
  }
  return {
    ...p,
    points: null,
    rounds: null,
    note: '',
    start_game: s.total_rounds && start > s.total_rounds ? '' : start,
    end_game: s.total_rounds && start > s.total_rounds ? '' : start,
  };
}

export function gameResultLedger(s, p, { amount }) {
  return /* HTML */ `
    <p class="subtle">
      要更正已填寫的成績，請點該筆紀錄右側的鉛筆。要記錄其他將數，請按「新增分段成績」。
    </p>
    <p class="subtle">可一次填寫一將或連續多將的合計；休息的將數不需填寫，不同紀錄不可重疊。</p>
    <div class="range-ledger">
      ${(p.entries || [])
        .map(
          (entry) => `<div class="range-ledger-entry">
        <div><strong>${gameRangeLabel(entry)}</strong><span>${amount(entry.points)} 點</span>
        ${entry.note ? `<p>${esc(entry.note)}</p>` : ''}</div>
        <div class="participant-result-actions">
          <button type="button" class="session-rename danger-text" data-action="delete-range-result" data-id="${esc(s.id)}" data-player="${esc(p.id)}" data-entry="${esc(entry.id)}" aria-label="刪除${gameRangeLabel(entry)}成績">×</button>
          <button type="button" class="session-rename" data-action="range-edit" data-id="${esc(s.id)}" data-player="${esc(p.id)}" data-entry="${esc(entry.id)}" aria-label="編輯${gameRangeLabel(entry)}成績">${pencilIcon}</button>
        </div>
      </div>`,
        )
        .join('')}
    </div>
    <button
      type="button"
      class="primary range-add"
      data-action="range-edit"
      data-id="${esc(s.id)}"
      data-player="${esc(p.id)}"
    >
      ＋ 新增分段成績
    </button>
  `;
}
