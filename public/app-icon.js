// Installation artwork is saved per player on this device, separate from the page theme.
(() => {
  let key = null;
  let selected = 'default';
  function load() {
    selected = 'default';
    try {
      if (key && localStorage.getItem(key) === 'christmas') selected = 'christmas';
    } catch {}
  }
  document.addEventListener('app-icon-profile', (event) => {
    key = event.detail?.playerId ? `mahjong-app-icon:${event.detail.playerId}` : null;
    load();
    apply();
  });
  function apply() {
    document.documentElement.dataset.appIcon = selected;
    const christmas = selected === 'christmas';
    for (const link of document.querySelectorAll(
      'link[rel="icon"], link[rel="apple-touch-icon"]',
    )) {
      const original = link.dataset.defaultIcon || link.getAttribute('href');
      link.dataset.defaultIcon = original;
      link.setAttribute(
        'href',
        christmas ? original.replace(/(\.[a-z]+)$/, '_christmas$1?v=2') : original,
      );
    }
    document
      .querySelector('link[rel="manifest"]')
      ?.setAttribute(
        'href',
        christmas ? '/manifest_christmas.webmanifest' : '/manifest.webmanifest',
      );
    document
      .querySelectorAll('[data-app-icon]')
      .forEach((button) =>
        button.setAttribute('aria-pressed', String(button.dataset.appIcon === selected)),
      );
  }
  apply();
  document.addEventListener('DOMContentLoaded', apply);
  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-app-icon]');
    if (!button) return;
    selected = button.dataset.appIcon === 'christmas' ? 'christmas' : 'default';
    try {
      if (key) localStorage.setItem(key, selected);
    } catch {}
    apply();
  });
  window.addEventListener('storage', (event) => {
    if (event.key !== key && event.key !== null) return;
    selected = event.newValue === 'christmas' ? 'christmas' : 'default';
    apply();
  });
})();
