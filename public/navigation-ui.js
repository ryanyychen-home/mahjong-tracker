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
