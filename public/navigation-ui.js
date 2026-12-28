const navigationItems = [
  [
    'sessions',
    '/sessions',
    '牌局大廳',
    '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z"/>',
  ],
  [
    'rankings',
    '/rankings#total',
    '排行與走勢',
    '<rect x="3" y="13" width="4" height="8" rx="1"/><rect x="10" y="8" width="4" height="13" rx="1"/><rect x="17" y="3" width="4" height="18" rx="1"/>',
  ],
  [
    'payments',
    '/payments',
    '帳本',
    '<rect x="3" y="2" width="18" height="20" rx="2"/><path class="nav-icon-detail" d="M8 4v16M12 8h5M12 12h5"/>',
  ],
  [
    'profile',
    '/profile',
    '個人',
    '<circle cx="12" cy="6.5" r="4.5"/><path d="M5 21v-2a7 7 0 0 1 14 0v2Z"/>',
  ],
];

export function mainNavigation(active, { inert = false } = {}) {
  return /* HTML */ `
    <nav class="tabs" aria-label="主要導覽" ${inert ? 'inert' : ''}>
      ${navigationItems
        .map(
          ([key, href, label, icon]) =>
            `<a href="${href}" class="${active === key ? 'selected' : ''}" ${active === key ? 'aria-current="page"' : ''}><svg class="main-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icon}</svg><span>${label}</span></a>`,
        )
        .join('')}
    </nav>
  `;
}

let underlineResizeObserver;

// Carry the visible underline position across SPA renders, including loading shells.
export function renderMainContent(app, markup) {
  underlineResizeObserver?.disconnect();
  const previous = app.querySelector('.main-tab-underline') || app.querySelector('.tabs .selected');
  const before = previous?.getBoundingClientRect();
  if (Array.isArray(markup)) app.replaceChildren(...markup);
  else app.innerHTML = markup;
  for (const underline of app.querySelectorAll('.main-tab-underline')) underline.remove();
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
