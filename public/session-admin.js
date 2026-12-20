import { escapeHtml as esc, playerAvatarContent, playerTitle, pencilIcon } from './ui.js';
import { sessionPhase } from './session-time.js';

export function sessionAdminControls(session, state) {
  if (!state.admin) return '';
  const active = session.status === 'active';
  const future = sessionPhase(session) === 'future';
  const button = (action, label, extra = '') =>
    `<button type="button" data-action="${action}" data-id="${esc(session.id)}" ${extra}>${label}</button>`;
  return `<section class="session-admin-controls" aria-label="牌局操作"><div class="session-admin-actions">
    ${active && !future ? button('settle', '結算牌局', 'class="primary"') : ''}
    ${!active ? button('reopen', '重新開放牌局') : ''}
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
  const players =
    action === 'add-player'
      ? (state.players || []).filter(
          (player) => !session.participants.some((participant) => participant.id === player.id),
        )
      : session.participants;
  return `<section class="session-admin-player-picker"><h2>${labels[action]}</h2><p class="subtle">選擇玩家</p><div class="profile-list" role="region" aria-label="選擇玩家" tabindex="0">${players.length ? players.map((player) => `<button type="button" class="choice profile-choice" data-action="${action === 'add-player' ? 'add-selected-player' : action}" data-id="${esc(session.id)}" data-player="${esc(player.id)}"><span class="avatar" aria-hidden="true">${playerAvatarContent(player)}</span><span>${esc(player.name)}${playerTitle(player)}</span></button>`).join('') : '<p class="empty">沒有可選擇的玩家。</p>'}</div></section>`;
}
