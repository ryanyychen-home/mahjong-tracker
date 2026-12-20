import { escapeHtml as esc, playerLink } from './ui.js';

// Each bubble is the player's one saved score note, rather than a separate message.
export function sessionChatShell(session, state) {
  const notes = session.participants
    .flatMap((p, index) =>
      p.entries
        ? p.entries.map((entry) => ({ ...p, ...entry, id: p.id, joinOrder: p.join_order ?? index }))
        : [{ ...p, joinOrder: p.join_order ?? index }],
    )
    .filter((p) => p.points !== null && p.note?.trim())
    .slice()
    .sort(
      (a, b) => (a.end_game ?? Infinity) - (b.end_game ?? Infinity) || a.joinOrder - b.joinOrder,
    );
  const groups = new Map();
  for (const note of notes) {
    const label = note.end_game ? `第 ${note.end_game} 將` : '整場心得';
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(note);
  }
  return /* HTML */ `
    <section class="card session-chat" aria-label="牌桌聊天室">
      <div class="chat-thread" role="region" aria-label="玩家心得" tabindex="0">
        ${notes.length
          ? [...groups]
              .map(
                ([label, group]) => `<section class="chat-game-group" aria-label="${label}">
              <h3 class="chat-game-heading">${label}</h3>
              ${group
                .map(
                  (
                    p,
                  ) => `<article class="chat-message ${p.id === state.playerId ? 'chat-message-own' : ''}">
              <div class="chat-message-content">
                <div class="chat-message-meta">${playerLink(p, { avatar: true })}${p.id === state.playerId ? '<span>你</span>' : ''}</div>
                <div class="chat-bubble"><p>${esc(p.note)}</p></div>
              </div>
            </article>`,
                )
                .join('')}</section>`,
              )
              .join('')
          : `<div class="chat-empty"><span aria-hidden="true">🀄</span><p>${session.status === 'settled' ? '這場還沒有留下心得。' : '填寫成績時，順手留下一句心得吧。'}</p></div>`}
      </div>
    </section>
  `;
}

// Keep the thread inside the viewport without moving the session header or tabs.
export function fitSessionChat(thread) {
  if (!thread) return () => {};
  const update = () => {
    if (!thread.getClientRects().length) return;
    const top = Math.round(thread.getBoundingClientRect().top + window.scrollY);
    thread.style.setProperty('--chat-top', `${top}px`);
  };
  const observer = new ResizeObserver(update);
  observer.observe(thread);
  for (const element of document.querySelectorAll(
    'header, .tabs, .session-detail-card, .session-views',
  ))
    observer.observe(element);
  window.addEventListener('resize', update);
  update();
  return () => {
    observer.disconnect();
    window.removeEventListener('resize', update);
  };
}
