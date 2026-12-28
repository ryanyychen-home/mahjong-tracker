import { escapeHtml as esc, playerLink, playerTitle, currentStreakMarkup } from './ui.js';
import { gameRangeLabel } from './game-ranges.js';
import { moneyMicros, moneyMarkup } from './money.js';
import { sessionPhase } from './session-time.js';
import { playerTotals, playerCurrentStreak } from './stats.js';
import { sessionScoreTools } from './session-admin.js';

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
      ${(entry.rounds_played ?? 4) < 4 ? `<small>${entry.rounds_played} 圈</small>` : ''}
      ${amount(entry.points, false)}
    </td>`);
    game = end + 1;
  }
  return cells.join('');
}

const playerIdentity = (player) =>
  `<div class="session-summary-identity">${playerLink(player, { avatar: true, showTitle: false })}${playerTitle(player)}</div>`;

function sessionSummaryTable(session, state, { amount, future }) {
  return `<div class="session-game-scroll session-game-matrix-scroll">
    <table class="session-summary-table">
      <caption class="sr-only">${future ? '報名玩家的累積戰績' : '整場總計，輸贏單位為點，金額單位為美元'}</caption>
      <colgroup><col class="session-summary-player-column"/><col class="session-summary-points-column"/><col class="session-summary-rounds-column"/><col/></colgroup>
      <thead><tr><th scope="col">玩家</th><th scope="col">${future ? '累積輸贏' : '輸贏'}</th><th scope="col">將數</th><th scope="col">${future ? '連勝紀錄' : '金額'}</th></tr></thead>
      <tbody>${session.participants
        .map((player) => {
          const totals = future ? playerTotals(state, player) : player;
          return `<tr class="${player.id === state.playerId ? 'session-game-self' : ''}">
          <th scope="row">${playerIdentity(player)}</th>
          <td>${totals.points == null ? '<span class="subtle">尚未填寫</span>' : amount(totals.points, false)}</td>
          <td>${totals.rounds == null ? '—' : totals.rounds}</td>
          <td>${future ? `${currentStreakMarkup(playerCurrentStreak(state, player.id))} / ${currentStreakMarkup(playerCurrentStreak(state, player.id, 'game'))}` : player.points == null ? '—' : moneyMarkup(moneyMicros(player.points, session.multiplier_units), false)}</td>
        </tr>`;
        })
        .join('')}</tbody>
    </table>
  </div>`;
}

export function sessionGamesOverview(session, state, { amount, page = 0, expanded = false }) {
  if (!session.participants.length)
    return `<section class="session-game-overview"><div class="session-game-overview-heading"><h2>逐將成績</h2>${sessionScoreTools(session, state)}</div><div class="empty">尚無玩家加入，加入後即可查看逐將成績。</div></section>`;
  const future = sessionPhase(session) === 'future';
  const ranges = !future && session.recording_mode === 'ranges';
  expanded = Boolean(expanded && ranges);
  const window = sessionGameWindow(session, page);
  const games = ranges ? gameColumns(window) : [];
  const players = session.participants;
  return `<section class="session-game-overview" aria-label="牌局成績總覽">
    <div class="session-game-overview-heading"><h2>${future ? '報名玩家' : '牌局總覽'}</h2>${sessionScoreTools(session, state)}${
      ranges
        ? `<div class="session-scores-switch" role="group" aria-label="成績顯示方式" data-expanded="${expanded}">
      <button type="button" data-session-scores-toggle="${esc(session.id)}" data-scores-mode="summary" aria-pressed="${!expanded}" aria-controls="session-scores-${esc(session.id)}">整場</button>
      <button type="button" data-session-scores-toggle="${esc(session.id)}" data-scores-mode="games" aria-pressed="${expanded}" aria-controls="session-scores-${esc(session.id)}">逐將</button>
    </div>`
        : ''
    }</div>
    <div id="session-scores-${esc(session.id)}">
    ${
      ranges
        ? `
    <div class="session-game-scroll session-game-matrix-scroll session-score-rail" data-expanded="${expanded}" role="region" aria-label="牌局成績，使用切換按鈕查看逐將明細">
      <table class="session-summary-table session-score-table">
        <caption class="sr-only">整場摘要及逐將成績，成績單位為點，摘要金額單位為美元</caption>
        <colgroup><col class="rail-player"/><col class="rail-points"/><col class="rail-rounds"/><col class="rail-money"/>${games.map(() => '<col class="rail-game"/>').join('')}</colgroup>
        <thead><tr><th scope="col">玩家</th><th scope="col">輸贏</th><th scope="col">將數</th><th scope="col">金額</th>${games.map((game) => `<th scope="col"><span class="hidden sm:inline">第 </span>${game}<span class="sm:hidden">將</span><span class="hidden sm:inline"> 將</span></th>`).join('')}</tr></thead>
        <tbody>${players
          .map(
            (player) => `<tr class="${player.id === state.playerId ? 'session-game-self' : ''}">
          <th scope="row">${playerIdentity(player)}</th>
          <td>${player.points == null ? '<span class="subtle">尚未填寫</span>' : amount(player.points, false)}</td>
          <td>${player.rounds ?? '—'}</td>
          <td>${player.points == null ? '—' : moneyMarkup(moneyMicros(player.points, session.multiplier_units), false)}</td>
          ${sessionGameCells(player, window, { amount })}
        </tr>`,
          )
          .join('')}</tbody>
      </table>
    </div><div data-score-navigation ${expanded ? '' : 'hidden'}>${sessionGameNavigation(session, 'games', page)}</div>`
        : sessionSummaryTable(session, state, { amount, future })
    }
    </div>
  </section>`;
}
