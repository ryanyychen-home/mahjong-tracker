// Installation artwork is saved per player on this device, separate from the page theme.
(() => {
  let key = null;
  let selected = 'default';
  function load() {
    selected = 'default';
    try {
      const saved = key && localStorage.getItem(key);
      if (['theme', 'christmas', 'newyear'].includes(saved)) {
        selected = 'theme';
        if (saved !== 'theme') localStorage.setItem(key, 'theme');
      }
    } catch {}
  }
  document.addEventListener('app-icon-profile', (event) => {
    key = event.detail?.playerId ? `mahjong-app-icon:${event.detail.playerId}` : null;
    load();
    apply();
  });
  function apply() {
    const season = document.documentElement.dataset.season;
    const seasonal = ['christmas', 'newyear'].includes(season) && selected === 'theme';
    const effective = seasonal ? 'theme' : 'default';
    const version = season === 'christmas' ? 2 : 1;
    document.documentElement.dataset.appIcon = effective;
    for (const link of document.querySelectorAll(
      'link[rel="icon"], link[rel="apple-touch-icon"]',
    )) {
      const original = link.dataset.defaultIcon || link.getAttribute('href');
      link.dataset.defaultIcon = original;
      link.setAttribute(
        'href',
        seasonal ? original.replace(/(\.[a-z]+)$/, `_${season}$1?v=${version}`) : original,
      );
    }
    document
      .querySelector('link[rel="manifest"]')
      ?.setAttribute(
        'href',
        seasonal ? `/manifest_${season}.webmanifest` : '/manifest.webmanifest',
      );
    document
      .querySelectorAll('button[data-app-icon]')
      .forEach((button) =>
        button.setAttribute('aria-pressed', String(button.dataset.appIcon === effective)),
      );
  }
  apply();
  document.addEventListener('DOMContentLoaded', apply);
  document.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-app-icon]');
    if (!button) return;
    selected = button.dataset.appIcon === 'theme' ? 'theme' : 'default';
    try {
      if (key) localStorage.setItem(key, selected);
    } catch {}
    apply();
  });
  window.addEventListener('storage', (event) => {
    if (event.key !== key && event.key !== null) return;
    selected = ['theme', 'christmas', 'newyear'].includes(event.newValue) ? 'theme' : 'default';
    apply();
  });
})();
