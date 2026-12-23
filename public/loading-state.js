const bar = (width = 'full', extra = '') =>
  `<span class="skeleton-bar skeleton-${width} ${extra}"></span>`;
const tabs = (count = 3, pageLevel = false) =>
  `<div class="skeleton-tabs" ${pageLevel ? 'data-page-subtabs' : ''} style="grid-template-columns:repeat(${count},minmax(0,1fr))">${Array.from({ length: count }, () => bar()).join('')}</div>`;
const rows = (count) =>
  `<div class="skeleton-list">${Array.from({ length: count }, () => `<div class="skeleton-list-row">${bar('avatar')}<div>${bar('medium')}${bar('long')}</div>${bar('score')}</div>`).join('')}</div>`;
const filter = () => `<div class="skeleton-filter">${bar()}</div>`;
const profileContent = () => `<section class="compact-profile skeleton-profile">
  <div class="skeleton-identity">${bar('avatar')}<div>${bar('medium')}${bar('short')}</div>${bar('score')}</div>
  ${bar('medium', 'skeleton-contact')}
  <div class="skeleton-stats">${Array.from({ length: 3 }, () => `<div>${bar('short')}${bar('medium')}</div>`).join('')}</div>
  ${bar('medium')}
</section><div class="skeleton-records">${bar('short')}${Array.from({ length: 2 }, () => `<div>${bar()}${bar()}</div>`).join('')}</div>`;

export function pageLoadingPlaceholder(route, hash = '', standalone = false, started = 0) {
  let content, label;
  const profile =
    route.page === 'profile' ||
    route.page === 'player' ||
    (route.page === 'rankings' && hash === '#profile');
  if (profile) {
    label = '個人戰績';
    content = (standalone || route.page === 'profile' ? '' : tabs(2)) + profileContent();
  } else if (route.page === 'rankings') {
    label = '排行與走勢';
    content =
      tabs(2, true) + filter() + (hash === '#trend' ? bar('full', 'skeleton-chart') : rows(6));
  } else if (route.page === 'sessions') {
    label = '牌局大廳';
    content = `<div class="skeleton-lobby-heading">${bar('short')}${bar('long', 'skeleton-heading')}${bar('medium')}</div>${bar('medium')}<div class="skeleton-session-cards">${Array.from({ length: 2 }, () => `<div class="card">${bar('short')}${bar('long', 'skeleton-card-title')}${bar('medium')}${bar('full', 'skeleton-card-meta')}</div>`).join('')}</div>${bar('medium')}${rows(3)}`;
  } else if (route.page === 'session') {
    label = '牌局詳情';
    content = `<div class="card skeleton-session-detail">${bar('short')}${bar('long', 'skeleton-heading')}${bar('medium')}</div>${tabs(3, true)}${rows(4)}`;
  } else if (route.page === 'payments') {
    label = '付款與收款';
    content =
      tabs(2, true) +
      `<div class="skeleton-payment-summary">${bar('medium')}${bar('score')}</div>` +
      rows(5);
  } else return null;
  return `<div class="page-loading" data-loading-start="${started}" role="status" aria-busy="true" aria-label="正在載入${label}"><span class="sr-only">正在載入資料…</span><div aria-hidden="true">${content}</div></div>`;
}
