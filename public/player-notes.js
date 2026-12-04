import { escapeHtml as esc } from './ui.js';
import { moneyMicros, moneyMarkup } from './money.js';
import { gameRangeLabel } from './game-ranges.js';

// Notes remain paired with their original session result, including explicit zero.
export function playerNotes(sessions, playerId) {
  return sessions
    .filter((session) => !session.deleted_at)
    .flatMap((session) => {
      const result = session.participants.find((p) => p.id === playerId);
      if (result?.entries)
        return result.entries
          .filter((entry) => entry.note?.trim())
          .map((entry) => ({
            session,
            result: { ...entry, rounds: entry.end_game - entry.start_game + 1 },
            range: gameRangeLabel(entry),
          }));
      return result && result.points !== null && result.note?.trim() ? [{ session, result }] : [];
    })
    .sort(
      (a, b) =>
        b.session.date.localeCompare(a.session.date) ||
        (b.session.created_at || '').localeCompare(a.session.created_at || '') ||
        b.session.id.localeCompare(a.session.id),
    );
}

export function playerNoteCloud(sessions, playerId, { amount }) {
  const notes = playerNotes(sessions, playerId);
  return /* HTML */ `
    <section class="card player-note-section" aria-labelledby="player-notes-heading">
      <div class="section-head"><h2 id="player-notes-heading">牌桌語錄</h2></div>
      ${notes.length
        ? `<div class="player-note-cloud">${notes
            .map(
              ({ session, result, range }) => /* HTML */ `
                <details
                  class="player-note-entry ${result.note.trim().length > 40
                    ? 'player-note-long'
                    : ''}"
                >
                  <summary title="${esc(session.date)} · ${esc(session.title || '日常牌局')}">
                    <span class="player-note-quote">${esc(result.note.trim())}</span>
                    <span class="player-note-score">${amount(result.points, false)} 點</span>
                  </summary>
                  <div class="player-note-details">
                    <div class="player-note-meta">
                      ${range ? `<span>${range}</span>` : ''}
                      <time datetime="${esc(session.date)}">${esc(session.date)}</time>
                      <span>${session.status === 'settled' ? '已結算' : '進行中'}</span>
                    </div>
                    <div class="player-note-meta">
                      <span>
                        ${moneyMarkup(moneyMicros(result.points, session.multiplier_units))}
                      </span>
                      <span>${result.rounds} 將</span>
                    </div>
                    <a href="/sessions/${esc(session.id)}">
                      ${esc(session.title || '日常牌局')} ↗
                    </a>
                  </div>
                </details>
              `,
            )
            .join('')}</div>`
        : '<div class="empty">還沒有留下心得，下一場來寫一句吧。</div>'}
    </section>
  `;
}
