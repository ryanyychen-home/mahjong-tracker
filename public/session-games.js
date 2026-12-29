import {
  escapeHtml as esc,
  playerLink,
  playerTitle,
  playerAvatarContent,
  pencilIcon,
  currentStreakMarkup,
} from './ui.js';
import { gameRangeLabel } from './game-progress.js';
import { moneyMicros, moneyMarkup } from './money.js';
import { sessionPhase } from './session-time.js';
import { playerTotals, playerCurrentStreak } from './stats.js';
import { searchPlayers, playerPickerChoices } from './player-search.js';

const pageSize = 12;
export function sessionGameWindow(session, page = 0) {
  const total = Math.max(1, session.total_rounds || 1);
  const pages = Math.ceil(total / pageSize);
  const current = Math.max(0, Math.min(pages - 1, Number.isSafeInteger(page) ? page : 0));
  const start = current * pageSize + 1;
  return { page: current, pages, start, end: Math.min(total, start + pageSize - 1) };
}

function sessionGameNavigation(session, view, page = 0) {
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
      <thead><tr><th scope="col">玩家</th><th scope="col">${future ? '累積輸贏' : '輸贏'}</th><th scope="col">將數</th><th scope="col">${future ? '連勝紀錄 (場/將)' : '金額'}</th></tr></thead>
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

export function sessionAdminControls(session, state) {
  if (!state.admin) return '';
  const active = session.status === 'active';
  const future = sessionPhase(session) === 'future';
  const button = (action, label, extra = '') =>
    `<button type="button" data-action="${action}" data-id="${esc(session.id)}" ${extra}>${label}</button>`;
  return `<section class="session-admin-controls" aria-label="牌局操作"><div class="session-admin-actions">
    ${button('delete', future ? '刪除未來牌局' : active ? '刪除進行中的牌局' : '刪除牌局紀錄', 'class="danger-text"')}
  </div></section>`;
}

export function sessionScoreTools(session, state) {
  if (!state.admin || session.status !== 'active') return '';
  const add =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="9" cy="7" r="4"/><path stroke-linecap="round" stroke-linejoin="round" d="M2 21v-2a7 7 0 0 1 14 0v2M17 10h5M19.5 7.5v5"/></svg>';
  const remove =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="9" cy="7" r="4"/><path stroke-linecap="round" stroke-linejoin="round" d="M2 21v-2a7 7 0 0 1 14 0v2M17 10h5"/></svg>';
  const tools = [['add-player', '加入玩家', add]];
  if (session.participants.length && sessionPhase(session) === 'active')
    tools.push(['edit-result', '編輯成績', pencilIcon]);
  if (session.participants.length) tools.push(['remove-player', '移除玩家', remove]);
  return `<div class="session-score-tools" role="group" aria-label="玩家與成績管理">${tools
    .map(
      ([action, label, icon]) =>
        `<button type="button" class="session-score-action${action === 'remove-player' ? ' danger-text' : ''}" data-action="${action === 'add-player' ? action : 'pick-' + action}" data-id="${esc(session.id)}" aria-label="${label}" title="${label}" aria-haspopup="dialog">${icon}</button>`,
    )
    .join('')}</div>`;
}

export function sessionAdminPlayerPicker(session, state, action) {
  if (!state.admin || session.status !== 'active') return '';
  const labels = {
    'add-player': '加入玩家',
    'edit-result': '編輯成績',
    'remove-player': '移除玩家',
  };
  if (!labels[action] || (sessionPhase(session) !== 'active' && action === 'edit-result'))
    return '';
  if (action === 'add-player')
    return `<section class="session-admin-player-picker"><h2>加入玩家</h2>
      <form id="session-player-search-form" class="session-player-search-form" role="search">
        <label for="session-player-search">搜尋或建立玩家</label>
        <div class="session-player-search-row"><input id="session-player-search" name="name" type="search" placeholder="輸入玩家姓名" autocomplete="off" aria-describedby="session-player-feedback" /><button type="submit" aria-label="搜尋玩家" title="搜尋玩家"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg></button></div>
        <p id="session-player-feedback" class="field-warning" data-field-warning="name" role="alert" hidden></p>
      </form>
      <div id="session-player-choices" class="profile-list" role="region" aria-label="玩家搜尋結果" tabindex="0">${sessionAdminPlayerChoices(session, state)}</div></section>`;
  const players = session.participants;
  return `<section class="session-admin-player-picker${action === 'remove-player' ? ' session-remove-player-picker' : ''}"><h2>${labels[action]}</h2><p class="subtle">選擇玩家</p><div class="profile-list" role="region" aria-label="選擇玩家" tabindex="0">${players.length ? players.map((player) => `<button type="button" class="choice profile-choice" data-action="${action}" data-id="${esc(session.id)}" data-player="${esc(player.id)}"><span class="avatar" aria-hidden="true">${playerAvatarContent(player)}</span><span class="session-admin-player-identity"><span class="session-admin-player-name" title="${esc(player.name)}">${esc(player.name)}</span>${playerTitle(player)}</span></button>`).join('') : '<p class="empty">沒有可選擇的玩家。</p>'}</div></section>`;
}

export function sessionAdminPlayerChoices(session, state, query = '') {
  if (!state.admin || session.status !== 'active') return '';
  const name = query.trim();
  const available = (state.players || []).filter(
    (player) => !session.participants.some((member) => member.id === player.id),
  );
  const { exact, partial, approximate } = searchPlayers(available, name);
  const { canCreate, exact: existing } = searchPlayers(state.players || [], name);
  const count = exact.length + partial.length + approximate.length;
  const choices = (players) =>
    playerPickerChoices(players, { action: 'add-selected-player', sessionId: session.id });
  const status = name
    ? count
      ? `找到 ${count} 位玩家`
      : existing.length
        ? '此玩家已在牌局中。'
        : '找不到符合的玩家。'
    : available.length
      ? `共 ${available.length} 位玩家`
      : '沒有可選擇的玩家；輸入姓名建立新玩家。';
  return `<p class="subtle" role="status">${status}</p>${choices([...exact, ...partial])}${approximate.length ? `<p class="player-search-group">相近姓名</p>${choices(approximate)}` : ''}${canCreate ? `<button type="button" class="choice primary" data-action="create-session-player" data-id="${esc(session.id)}" data-name="${esc(name)}">建立「${esc(name)}」並加入</button>` : ''}${name.length > 12 && !count ? '<p class="negative">姓名最多 12 字。</p>' : ''}`;
}
