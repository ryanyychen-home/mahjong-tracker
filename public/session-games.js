import { escapeHtml as esc, playerLink, playerTitle } from './ui.js';
import { gameRangeLabel } from './game-ranges.js';

const pageSize = 12;
export function sessionGameWindow(session, page = 0) {
  const total = Math.max(1, session.total_rounds || 1);
  const pages = Math.ceil(total / pageSize);
  const current = Math.max(0, Math.min(pages - 1, Number.isSafeInteger(page) ? page : 0));
  const start = current * pageSize + 1;
  return { page: current, pages, start, end: Math.min(total, start + pageSize - 1) };
}

export function sessionGameNavigation(session, view, page = 0) {
  const window = sessionGameWindow(session, page);
  if (window.pages === 1) return '';
  const button = (target, label, disabled) =>
    `<button type="button" data-session-game-page="${target}" data-game-view="${view}" data-game-session="${esc(session.id)}" ${disabled ? 'disabled' : ''}>${label}</button>`;
  return `<div class="session-game-navigation" data-game-navigation="${view}">
    ${button(window.page - 1, '← 前 12 將', window.page === 0)}
    <span role="status">第 ${window.start}–${window.end} 將／共 ${session.total_rounds} 將</span>
    ${button(window.page + 1, '後 12 將 →', window.page === window.pages - 1)}
  </div>`;
}

function gameColumns(window) {
  return Array.from(
    { length: window.end - window.start + 1 },
    (_, offset) => window.start + offset,
  );
}

// Combined reports retain their recorded total and span their actual game columns.
export function sessionGameCells(player, window, { amount }) {
  const entries = (player.entries || []).filter(
    (entry) => entry.end_game >= window.start && entry.start_game <= window.end,
  );
  const cells = [];
  for (let game = window.start; game <= window.end; ) {
    const entry = entries.find((entry) => entry.start_game <= game && entry.end_game >= game);
    if (!entry) {
      cells.push(
        `<td class="session-game-empty" data-game-start="${game}" aria-label="第 ${game} 將尚無紀錄"></td>`,
      );
      game++;
      continue;
    }
    const end = Math.min(entry.end_game, window.end);
    const combined = entry.end_game > entry.start_game;
    cells.push(`<td data-game-start="${game}" colspan="${end - game + 1}" class="${combined ? 'session-game-combined' : ''}">
      ${combined ? `<small>${gameRangeLabel(entry)} 合計</small>` : ''}
      ${amount(entry.points, false)}
    </td>`);
    game = end + 1;
  }
  return cells.join('');
}

export function playerGameStrip(session, player, { amount }) {
  return `<div class="player-game-tags" role="list" aria-label="${esc(player.name)}的逐將成績">
    ${(player.entries || [])
      .slice()
      .sort((a, b) => a.start_game - b.start_game)
      .map(
        (
          entry,
        ) => `<span class="game-result-tag" role="listitem" aria-label="${gameRangeLabel(entry)}">
      <span class="sm:hidden">${entry.start_game === entry.end_game ? entry.start_game : entry.start_game + '–' + entry.end_game}將</span>
      <span class="hidden sm:inline">${gameRangeLabel(entry)} ·</span>
      ${amount(entry.points, false)}<span class="hidden sm:inline">點</span>
    </span>`,
      )
      .join('')}
  </div>`;
}

export function sessionGamesOverview(session, state, { amount, page = 0 }) {
  if (!session.participants.length)
    return '<div class="empty">尚無玩家加入，加入後即可查看逐將成績。</div>';
  const ranges = session.recording_mode === 'ranges';
  const window = sessionGameWindow(session, page);
  const games = ranges ? gameColumns(window) : [];
  const players = session.participants
    .slice()
    .sort((a, b) => Number(b.id === state.playerId) - Number(a.id === state.playerId));
  return `<section class="session-game-overview" aria-label="逐將成績總覽">
    <div class="session-game-overview-heading"><h2>逐將成績</h2><span>${players.length} 位玩家 · 單位：點</span></div>
    ${ranges ? sessionGameNavigation(session, 'games', page) : ''}
    <div class="session-game-scroll session-game-matrix-scroll" role="region" aria-label="玩家逐將成績，可左右捲動" tabindex="0">
      <table class="session-game-table session-game-matrix">
        <caption class="sr-only">玩家為列、將數為欄，成績單位為點</caption>
        <colgroup><col class="session-game-player-column" />${games.map(() => '<col class="session-game-column" />').join('')}<col class="session-game-column session-game-total-column" /></colgroup>
        <thead><tr><th scope="col">玩家</th>${games.map((game) => `<th scope="col"><span class="hidden sm:inline">第 </span>${game}<span class="sm:hidden">將</span><span class="hidden sm:inline"> 將</span></th>`).join('')}<th scope="col" class="session-game-total-heading">整場總計</th></tr></thead>
        <tbody>${players
          .map(
            (player) => `<tr class="${player.id === state.playerId ? 'session-game-self' : ''}">
          <th scope="row"><div class="session-game-player">
            ${playerLink(player, { avatar: true, showTitle: false })}${playerTitle(player)}
            ${player.id === state.playerId ? '<small class="session-game-self-label">你</small>' : ''}
            ${player.points === null ? '' : `<span class="session-game-mobile-total"><span>合計</span>${amount(player.points, false)}</span>`}
          </div></th>
          ${ranges ? sessionGameCells(player, window, { amount }) : ''}
          <td class="session-game-total">${player.points === null ? '' : amount(player.points, false)}</td>
        </tr>`,
          )
          .join('')}</tbody>
      </table>
    </div>
  </section>`;
}
