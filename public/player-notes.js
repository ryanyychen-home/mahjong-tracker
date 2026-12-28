import { escapeHtml as esc } from './ui.js';
import { moneyMicros, moneyMarkup } from './money.js';
import { gameRangeLabel, entryEquivalentGames } from './game-progress.js';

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
            result: { ...entry, rounds: entryEquivalentGames(entry) },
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
  const quoteWidths = notes.map(({ result }) =>
    Math.min(
      640,
      Math.max(
        120,
        ...result.note
          .split('\n')
          .map((line) =>
            Array.from(line).reduce(
              (width, char) => width + (/[^\u0000-\u00ff]/.test(char) ? 20 : 10),
              90,
            ),
          ),
      ),
    ),
  );
  const canvasWidth = Math.max(
    760,
    Math.min(
      2800,
      Math.ceil(Math.sqrt(quoteWidths.reduce((sum, width) => sum + width, 0) * 120) / 100) * 100,
    ),
  );
  return /* HTML */ `
    <details class="player-note-section" aria-labelledby="player-notes-heading">
      <summary class="section-head">
        <h2 id="player-notes-heading">
          牌桌語錄
          <svg
            class="profile-notes-chevron"
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            aria-hidden="true"
          >
            <path d="m5 7 5 5 5-5" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </h2>
        <span class="subtle">${notes.length} 則</span>
      </summary>
      ${notes.length
        ? `        <div class="quote-canvas-viewport" data-quote-viewport role="region" aria-label="玩家語錄畫布" aria-describedby="quote-canvas-help" tabindex="0">
        <div class="player-note-cloud" data-quote-board data-quote-width="${canvasWidth}">${notes
          .map(
            ({ session, result, range }) => /* HTML */ `
              <details class="player-note-entry">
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
                  <a href="/sessions/${esc(session.id)}">${esc(session.title || '日常牌局')} ↗</a>
                </div>
              </details>
            `,
          )
          .join('')}</div></div>
        <div class="quote-canvas-toolbar">
          <div class="quote-zoom-controls" role="group" aria-label="語錄畫布縮放">
            <button type="button" data-quote-zoom="out" aria-label="縮小語錄" title="縮小">−</button>
            <output data-quote-zoom-label aria-live="polite" aria-label="縮放比例"></output>
            <button type="button" data-quote-zoom="in" aria-label="放大語錄" title="放大">＋</button>
          </div>
          <button type="button" data-quote-zoom="reset" aria-label="重設語錄視野" title="重設縮放並置中">重設視野</button>
        </div>
            <p id="quote-canvas-help" class="quote-canvas-help"><span class="quote-desktop-hint">拖曳移動 · ＋／− 縮放 · 方向鍵移動</span><span class="quote-touch-hint">雙指移動畫布或縮放</span></p>`
        : '<div class="empty">還沒有留下心得，下一場來寫一句吧。</div>'}
    </details>
  `;
}
