import { playerNameKey } from './player-name.js';
import { escapeHtml as esc, playerAvatarContent, playerTitle } from './ui.js';
import { formatZelle } from './zelle.js';

// Keep first-time, switch-account, and admin session pickers visually consistent.
export function playerPickerChoices(players, { action, sessionId } = {}) {
  return players
    .map(
      (player) =>
        `<button type="button" class="choice profile-choice" ${
          action
            ? `data-action="${esc(action)}" data-id="${esc(sessionId)}" data-player="${esc(player.id)}"`
            : `data-select="${esc(player.id)}"`
        }><span class="avatar" aria-hidden="true">${playerAvatarContent(player)}</span><span class="profile-choice-details"><span class="profile-choice-name">${esc(player.name)}${playerTitle(player)}</span><small>${esc(formatZelle(player.zelle) || '尚未填寫 Zelle')}</small></span></button>`,
    )
    .join('');
}

// Search is more forgiving than identity validation; never use this key for uniqueness.
const searchKey = (name) => playerNameKey(name).replace(/\s+/gu, '');
const latin = /^\p{Script=Latin}+$/u;

// Adjacent swapped letters count as one typo, just like one insertion/deletion/replacement.
function typoDistance(a, b, limit) {
  if (Math.abs(a.length - b.length) > limit) return Infinity;
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  let beforePrevious;
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        current[j] = Math.min(current[j], beforePrevious[j - 2] + 1);
    }
    beforePrevious = previous;
    previous = current;
  }
  return previous[b.length];
}

export function searchPlayers(players, query = '') {
  const name = query.trim();
  const key = searchKey(name);
  const exact = [];
  const partial = [];
  const nearby = [];
  const fuzzy = key.length >= 3 && latin.test(key);
  for (const [index, player] of players.entries()) {
    const candidate = searchKey(player.name);
    if (key && candidate === key) exact.push(player);
    else if (!key || candidate.includes(key)) partial.push(player);
    else if (fuzzy) {
      const terms = new Set([candidate, ...playerNameKey(player.name).split(' ')]);
      let distance = Infinity;
      for (const term of terms) {
        if (term.length < 3 || !latin.test(term)) continue;
        const limit = Math.min(key.length, term.length) >= 8 ? 2 : 1;
        const score = typoDistance(key, term, limit);
        if (score <= limit) distance = Math.min(distance, score);
      }
      if (Number.isFinite(distance)) nearby.push({ player, distance, index });
    }
  }
  nearby.sort((a, b) => a.distance - b.distance || a.index - b.index);
  return {
    exact,
    partial,
    approximate: nearby.map(({ player }) => player),
    canCreate: Boolean(name && name.length <= 12 && !exact.length && !partial.length),
  };
}
