function refreshAppButton(refreshing) {
  return `<button type="button" class="app-refresh${refreshing ? ' is-refreshing' : ''}" data-refresh-app aria-label="重新整理" title="重新整理" ${refreshing ? 'disabled aria-busy="true"' : ''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M19.8 7.8A8.5 8.5 0 1 0 20.1 15M20 3v5h-5"/></svg></button>`;
}

export function mainNavigation(active, { refreshing = false, inert = false } = {}) {
  return /* HTML */ `
    <nav class="tabs" aria-label="主要導覽" ${inert ? 'inert' : ''}>
      <a
        href="/sessions"
        class="${active === 'sessions' ? 'selected' : ''}"
        ${active === 'sessions' ? 'aria-current="page"' : ''}
      >
        牌局大廳
      </a>
      <a
        href="/rankings#total"
        class="${active === 'rankings' ? 'selected' : ''}"
        ${active === 'rankings' ? 'aria-current="page"' : ''}
      >
        排行與走勢
      </a>
      <a
        href="/payments"
        class="${active === 'payments' ? 'selected' : ''}"
        ${active === 'payments' ? 'aria-current="page"' : ''}
      >
        付款與收款
      </a>
      ${refreshAppButton(refreshing)}
    </nav>
  `;
}

let underlineResizeObserver;

// Carry the visible underline position across SPA renders, including loading shells.
export function renderMainContent(app, markup) {
  underlineResizeObserver?.disconnect();
  const previous = app.querySelector('.main-tab-underline') || app.querySelector('.tabs .selected');
  const before = previous?.getBoundingClientRect();
  app.innerHTML = markup;
  const nav = app.querySelector('.tabs');
  const selected = nav?.querySelector('.selected');
  if (!selected) return;
  const after = selected.getBoundingClientRect();
  const bounds = nav.getBoundingClientRect();
  const line = document.createElement('span');
  line.className = 'main-tab-underline';
  line.setAttribute('aria-hidden', 'true');
  line.style.left = `${after.left - bounds.left}px`;
  line.style.width = `${after.width}px`;
  nav.append(line);
  underlineResizeObserver = new ResizeObserver(() => {
    const current = selected.getBoundingClientRect();
    line.style.left = `${current.left - nav.getBoundingClientRect().left}px`;
    line.style.width = `${current.width}px`;
  });
  underlineResizeObserver.observe(nav);
  if (before && after.width && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const dx = before.left - after.left;
    const scale = before.width / after.width;
    if (Math.abs(dx) > 0.5 || Math.abs(scale - 1) > 0.01)
      line.animate(
        [
          { transform: `translateX(${dx}px) scaleX(${scale})` },
          { transform: 'translateX(0) scaleX(1)' },
        ],
        { duration: 220, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' },
      );
  }
}
