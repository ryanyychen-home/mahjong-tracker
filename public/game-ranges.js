import { escapeHtml as esc, pencilIcon } from './ui.js';

export const gameRangeLabel = (entry) =>
  entry.start_game === entry.end_game
    ? `第 ${entry.start_game} 將`
    : `第 ${entry.start_game}–${entry.end_game} 將`;
export const entryRounds = (entry) =>
  entry.participation_rounds ?? entry.end_game - entry.start_game + 1;

export function nextGameEntry(s, p) {
  return {
    ...p,
    points: null,
    rounds: null,
    note: '',
    start_game: '',
    end_game: '',
  };
}

export function gameResultLedger(s, p, { amount, editable = true, editor = '' }) {
  return /* HTML */ `
    ${editable
      ? `<button type="button" class="primary range-add" data-action="range-edit" data-id="${esc(s.id)}" data-player="${esc(p.id)}">＋ 新增成績</button>`
      : ''}
    ${editor}
    <div class="range-ledger">
      ${(p.entries || [])
        .map(
          (entry) => `<div class="range-ledger-entry">
        <div><strong>${gameRangeLabel(entry)}</strong><span>${amount(entry.points)} 點</span>
        ${entry.note ? `<p>${esc(entry.note)}</p>` : ''}</div>
        ${
          editable
            ? `<div class="participant-result-actions">
          <button type="button" class="session-rename danger-text" data-action="delete-range-result" data-id="${esc(s.id)}" data-player="${esc(p.id)}" data-entry="${esc(entry.id)}" aria-label="刪除${gameRangeLabel(entry)}成績">×</button>
          <button type="button" class="session-rename" data-action="range-edit" data-id="${esc(s.id)}" data-player="${esc(p.id)}" data-entry="${esc(entry.id)}" aria-label="編輯${gameRangeLabel(entry)}成績">${pencilIcon}</button>
        </div>`
            : ''
        }
      </div>`,
        )
        .join('')}
    </div>
  `;
}
