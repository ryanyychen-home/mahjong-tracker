import { titleColor } from './title-colors.js';
import { textAccentColor } from './avatar-color.js';

export const escapeHtml = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (character) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character],
  );

export function confirmationActions(label, { danger = false, cancel = '取消' } = {}) {
  return `<div class="confirmation-actions"><button type="button" data-dismiss-modal>${escapeHtml(cancel)}</button><button type="submit" class="primary${danger ? ' danger' : ''}">${escapeHtml(label)}</button></div>`;
}

export const pencilIcon =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="m16 3 5 5M3 21l5-1L21 7a2 2 0 0 0-5-5L3 15v6Z"/></svg>';

export const currentStreakMarkup = (streak) =>
  streak
    ? `<span class="${streak > 0 ? 'positive' : 'negative'}">${streak > 0 ? '勝' : '輸'}${Math.abs(streak)}</span>`
    : '<span class="muted">0</span>';

export function companionRolePreview(playerId, category, records) {
  const names = records
    .slice(0, 3)
    .map(({ player }) => playerLink(player, { showTitle: false }))
    .join('');
  const remaining = records.length - 3;
  return names
    ? names +
        (remaining > 0
          ? `<button type="button" class="companion-more" data-companion-category="${escapeHtml(category)}" data-companion-player="${escapeHtml(playerId)}" data-companion-reverse="true" aria-haspopup="dialog" aria-label="查看其餘 ${remaining} 位玩家">＋${remaining} 位</button>`
          : '')
    : '<small>尚無紀錄</small>';
}

export function playerTitle(player) {
  return player.title
    ? `<span class="player-title" data-title-color="${titleColor(player.title_color)}" aria-label="稱號：${escapeHtml(player.title)}"><span class="player-title-text">${escapeHtml(player.title)}</span></span>`
    : '';
}

export function playerLink(player, { avatar = false, showTitle = true } = {}) {
  const icon = avatar
    ? `<span class="avatar player-link-avatar" aria-hidden="true">${playerAvatarContent(player)}</span>`
    : '';
  return `<a class="player-link" href="/players/${escapeHtml(player.id)}" title="查看${escapeHtml(player.name)}的玩家頁面">${icon}<span class="player-link-name">${escapeHtml(player.name)}${showTitle ? playerTitle(player) : ''}</span><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="m6 4 4 4-4 4"/></svg></a>`;
}

export function playerAvatarContent({ id, name = '', avatarVersion }) {
  if (!avatarVersion)
    return `<span class="avatar-fallback" data-avatar-accent="${textAccentColor(name)}">${escapeHtml(Array.from(name.trim())[0] || '?')}</span>`;
  return `<img src="/api/avatars/${encodeURIComponent(id)}?v=${encodeURIComponent(avatarVersion)}" alt="" />`;
}

export function playerAvatars(participants, currentPlayerId) {
  const visible = participants.slice(0, 6);
  const current = participants.find((player) => player.id === currentPlayerId);
  if (current && !visible.includes(current)) visible[visible.length - 1] = current;
  return `<div class="avatars" role="group" aria-label="參與玩家">${
    visible
      .map((p) => {
        const label = `${p.name}${p.id === currentPlayerId ? ' · 你已參與此牌局' : ''}`;
        return `<span class="avatar ${p.id === currentPlayerId ? 'avatar-self' : ''}" role="img" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}">${playerAvatarContent(p)}</span>`;
      })
      .join('') || '<span class="muted">等待玩家加入</span>'
  }${participants.length > 6 ? `<span aria-label="其他 ${participants.length - 6} 位玩家">+${participants.length - 6}</span>` : ''}</div>`;
}

const warnedValues = new WeakMap();
function fieldValue(input) {
  if (input.type === 'checkbox' || input.type === 'radio') return String(input.checked);
  if (input.multiple && input.selectedOptions)
    return [...input.selectedOptions].map((option) => option.value).join('\0');
  return input.value;
}
export function setFieldWarning(input, feedback, message) {
  input.setAttribute('aria-invalid', String(Boolean(message)));
  feedback.textContent = message;
  feedback.hidden = !message;
  if (message) warnedValues.set(input, fieldValue(input));
  else warnedValues.delete(input);
}
export function fieldWarningValueChanged(input) {
  return warnedValues.has(input) && warnedValues.get(input) !== fieldValue(input);
}

export function fieldValidationMessage(input) {
  const validity = input.validity;
  if (validity.valid || input.disabled) return '';
  if (validity.customError) return input.validationMessage;
  const label = input.labels?.[0]?.textContent.trim().replace(/\s*[*＊]$/, '');
  if (validity.valueMissing) {
    if (input.type === 'checkbox' || input.type === 'radio') return '請勾選此項目。';
    if (input.tagName === 'SELECT') return label ? `請選擇${label}。` : '請選擇一個項目。';
    return label ? `請填寫${label}。` : '請填寫此欄位。';
  }
  if (validity.typeMismatch) {
    if (input.type === 'email') return '請輸入有效電子郵件地址。';
    if (input.type === 'url') return '請輸入有效網址。';
  }
  if (validity.badInput || validity.typeMismatch) return '請輸入有效數字。';
  if (validity.rangeUnderflow) return `請輸入大於或等於 ${input.min} 的數字。`;
  if (validity.rangeOverflow) return `請輸入小於或等於 ${input.max} 的數字。`;
  if (validity.stepMismatch)
    return input.step && input.step !== '1' ? `請依 ${input.step} 為單位輸入。` : '請輸入整數。';
  if (validity.tooLong) return `最多可輸入 ${input.maxLength} 字。`;
  if (validity.tooShort) return `至少需輸入 ${input.minLength} 字。`;
  if (validity.patternMismatch) return '請依照欄位要求的格式填寫。';
  return '請檢查此欄位。';
}
