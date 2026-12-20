import { announcementMarkdown, announcementExcerpt } from './announcement-markdown.js';
import { escapeHtml as esc } from './ui.js';
const dismissalKey = 'mahjong-dismissed-announcement';
export function announcementDismissal(storage = () => window.localStorage) {
  let dismissed = null;
  try {
    dismissed = storage().getItem(dismissalKey);
  } catch {
    /* In-memory dismissal remains available. */
  }
  return {
    get: () => dismissed,
    dismiss(id) {
      dismissed = id;
      try {
        storage().setItem(dismissalKey, id);
      } catch {
        /* Storage may be unavailable. */
      }
    },
  };
}
export function announcementBanner(announcement, dismissedId, { expanded = false } = {}) {
  if (!announcement || announcement.id === dismissedId) return '';
  const excerpt = announcementExcerpt(announcement.message);
  const contentId = `announcement-content-${esc(announcement.id)}`;
  return `<aside class="announcement-banner${expanded ? ' is-expanded' : ''}" aria-label="公告">
    <button type="button" class="announcement-open" data-announcement-open="${esc(announcement.id)}" aria-label="${expanded ? '收合公告' : '展開公告'}" aria-expanded="${expanded}" aria-controls="${contentId}"><span class="announcement-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="m3 10 15-6v16L3 14v-4Zm4 6 1 5h4l-2-4M21 9v6" stroke-linecap="round" stroke-linejoin="round"/></svg></span><span class="announcement-copy"><span class="announcement-label">公告</span>${expanded ? '' : `<span class="announcement-excerpt"><span class="announcement-scroll-track"><span class="announcement-scroll-text">${esc(excerpt)}</span><span class="announcement-scroll-copy" aria-hidden="true">${esc(excerpt)}</span></span></span>`}</span><span class="announcement-chevron" aria-hidden="true">›</span></button>
    <button type="button" class="announcement-dismiss" data-announcement-dismiss="${esc(announcement.id)}" aria-label="不再顯示這則公告">不再顯示</button>
    <div id="${contentId}" class="announcement-full-message" ${expanded ? '' : 'hidden'}>${expanded ? announcementMarkdown(announcement.message) : ''}</div>
  </aside>`;
}
export const announcementMessage = (message) =>
  `<div class="announcement-message">${announcementMarkdown(message)}</div>`;

export function fitAnnouncementScroll(
  viewport,
  { reduceMotion = false, readStyle = getComputedStyle } = {},
) {
  const track = viewport.querySelector('.announcement-scroll-track');
  const text = viewport.querySelector('.announcement-scroll-text');
  if (!track || !text) return;
  const width = text.getBoundingClientRect().width;
  const overflow = !reduceMotion && viewport.clientWidth > 0 && width > viewport.clientWidth + 1;
  viewport.classList.toggle('is-overflowing', overflow);
  if (overflow) {
    const distance = width + (parseFloat(readStyle(track).columnGap) || 32);
    viewport.style.setProperty('--announcement-travel', `${distance}px`);
    viewport.style.setProperty('--announcement-duration', `${Math.max(8, distance / 32)}s`);
  } else {
    viewport.style.removeProperty('--announcement-travel');
    viewport.style.removeProperty('--announcement-duration');
  }
}
export function enableAnnouncementScroll(banner) {
  const viewport = banner?.querySelector('.announcement-excerpt');
  if (!viewport) return () => {};
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let frame,
    disposed = false;
  const schedule = () => {
    if (disposed || frame !== undefined) return;
    frame = requestAnimationFrame(() => {
      frame = undefined;
      fitAnnouncementScroll(viewport, { reduceMotion: motion.matches });
    });
  };
  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : null;
  observer?.observe(viewport);
  window.addEventListener('resize', schedule);
  motion.addEventListener('change', schedule);
  document.fonts?.ready.then(schedule);
  document.fonts?.addEventListener('loadingdone', schedule);
  schedule();
  return () => {
    disposed = true;
    if (frame !== undefined) cancelAnimationFrame(frame);
    observer?.disconnect();
    window.removeEventListener('resize', schedule);
    motion.removeEventListener('change', schedule);
    document.fonts?.removeEventListener('loadingdone', schedule);
  };
}
