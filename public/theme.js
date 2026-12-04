// Apply before styles load so the saved/system appearance is used on first paint.
(() => {
  const storageKey = 'mahjong-appearance';
  const system = window.matchMedia('(prefers-color-scheme: dark)');
  const valid = new Set(['system', 'light', 'dark']);
  const modes = ['light', 'system', 'dark'];
  const labels = { light: '淺色模式', system: '跟隨系統', dark: '深色模式' };
  let preference = 'system';
  try {
    const saved = localStorage.getItem(storageKey);
    if (valid.has(saved)) preference = saved;
  } catch {
    // System matching remains available when browser storage is disabled.
  }

  function apply() {
    document.documentElement.dataset.appearance = preference;
    document.documentElement.dataset.theme =
      preference === 'system' ? (system.matches ? 'dark' : 'light') : preference;
    document.querySelectorAll('[data-theme-choice]').forEach((button) => {
      button.setAttribute('aria-pressed', String(button.dataset.themeChoice === preference));
    });
    document.querySelectorAll('[data-theme-cycle]').forEach((button) => {
      button.dataset.themeMode = preference;
      const label = `目前：${labels[preference]}；點擊切換至${labels[modes[(modes.indexOf(preference) + 1) % 3]]}`;
      button.setAttribute('aria-label', label);
      button.title = label;
    });
  }

  apply();
  document.addEventListener('DOMContentLoaded', apply);
  system.addEventListener('change', apply);
  window.addEventListener('storage', (event) => {
    if (event.key !== storageKey && event.key !== null) return;
    preference = valid.has(event.newValue) ? event.newValue : 'system';
    apply();
  });
  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-theme-choice]');
    const cycle = event.target.closest('[data-theme-cycle]');
    if (!button && !cycle) return;
    preference = cycle
      ? modes[(modes.indexOf(preference) + 1) % 3]
      : valid.has(button.dataset.themeChoice)
        ? button.dataset.themeChoice
        : 'system';
    try {
      localStorage.setItem(storageKey, preference);
    } catch {
      // Keep the selected appearance active for this page even without storage.
    }
    apply();
  });
})();
