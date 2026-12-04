import { escapeHtml as esc } from './ui.js';
import { comparePlayerNames } from './player-name.js';
import { gameRangeLabel } from './game-ranges.js';

// Each bubble is the player's one saved score note, rather than a separate message.
export function sessionChatShell(session, state) {
  const notes = session.participants
    .flatMap((p) =>
      p.entries
        ? p.entries.map((entry) => ({ ...p, note: entry.note, gameRange: gameRangeLabel(entry) }))
        : [p],
    )
    .filter((p) => p.points !== null && p.note?.trim())
    .slice()
    .sort(comparePlayerNames);
  return /* HTML */ `
    <section class="card session-chat" aria-label="牌桌聊天室">
      <div class="chat-heading">
        <div>
          <p class="chat-eyebrow">TABLE TALK</p>
          <h2>牌桌聊天室</h2>
          <p>這一局的名場面，都留在這裡。</p>
        </div>
        <span class="chat-status">
          ${session.status === 'settled'
            ? '已結算'
            : session.recording_mode === 'ranges'
              ? '分段心得'
              : '每人一則心得'}
        </span>
      </div>
      <div class="chat-thread" role="region" aria-label="玩家心得" tabindex="0">
        ${notes.length
          ? notes
              .map(
                (
                  p,
                ) => `<article class="chat-message ${p.id === state.playerId ? 'chat-message-own' : ''}">
              <span class="chat-avatar" aria-hidden="true">${esc(p.name.slice(0, 1))}</span>
              <div class="chat-message-content">
                <div class="chat-message-meta"><a href="/players/${esc(p.id)}">${esc(p.name)}</a>${p.id === state.playerId ? '<span>你</span>' : ''}</div>
                ${p.gameRange ? `<div class="chat-message-meta">${p.gameRange}</div>` : ''}
                <div class="chat-bubble"><p>${esc(p.note)}</p></div>
              </div>
            </article>`,
              )
              .join('')
          : `<div class="chat-empty"><span aria-hidden="true">🀄</span><p>${session.status === 'settled' ? '這場還沒有留下心得。' : '填寫成績時，順手留下一句心得吧。'}</p></div>`}
      </div>
    </section>
  `;
}
