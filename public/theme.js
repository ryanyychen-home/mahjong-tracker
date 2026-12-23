// Apply before styles load so the saved/system appearance is used on first paint.
(() => {
  const display = window.matchMedia('(display-mode: standalone)');
  const updateDisplay = () => {
    document.documentElement.dataset.appDisplay =
      display.matches || navigator.standalone === true ? 'standalone' : 'browser';
  };
  updateDisplay();
  display.addEventListener('change', updateDisplay);
  const storageKey = 'mahjong-appearance';
  const accentStorageKey = 'mahjong-accent';
  const accents = new Set(['purple', 'blue', 'teal', 'green', 'amber', 'rose']);
  let accent = 'purple';
  const system = window.matchMedia('(prefers-color-scheme: dark)');
  const valid = new Set(['system', 'light', 'dark']);
  let preference = 'system';
  try {
    const saved = localStorage.getItem(storageKey);
    if (valid.has(saved)) preference = saved;
    const savedAccent = localStorage.getItem(accentStorageKey);
    if (accents.has(savedAccent)) accent = savedAccent;
  } catch {
    // System matching remains available when browser storage is disabled.
  }

  function apply() {
    document.documentElement.dataset.accent = accent;
    document.documentElement.dataset.appearance = preference;
    document.documentElement.dataset.theme =
      preference === 'system' ? (system.matches ? 'dark' : 'light') : preference;
    // Match Safari/Android browser chrome to the actual tinted page edge,
    // including a manual appearance that differs from the system preference.
    const edgeColor = window
      .getComputedStyle?.(document.documentElement)
      .getPropertyValue('--viewport-background')
      .trim();
    if (edgeColor)
      document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
        meta.setAttribute('content', edgeColor);
      });
    document.querySelectorAll('[data-theme-choice]').forEach((button) => {
      button.setAttribute('aria-pressed', String(button.dataset.themeChoice === preference));
    });
    let accentLabel = '';
    document.querySelectorAll('[data-accent-choice]').forEach((button) => {
      const selected = button.dataset.accentChoice === accent;
      button.setAttribute('aria-pressed', String(selected));
      if (selected) accentLabel = button.dataset.accentName;
    });
    document.querySelectorAll('[data-accent-label]').forEach((label) => {
      label.textContent = accentLabel;
    });
  }

  apply();
  document.addEventListener('DOMContentLoaded', apply);
  system.addEventListener('change', apply);
  window.addEventListener('storage', (event) => {
    if (event.key === accentStorageKey)
      accent = accents.has(event.newValue) ? event.newValue : 'purple';
    else if (event.key === storageKey)
      preference = valid.has(event.newValue) ? event.newValue : 'system';
    else if (event.key === null) {
      preference = 'system';
      accent = 'purple';
    } else return;
    apply();
  });
  document.addEventListener('click', (event) => {
    const accentButton = event.target.closest('[data-accent-choice]');
    if (accentButton) {
      accent = accents.has(accentButton.dataset.accentChoice)
        ? accentButton.dataset.accentChoice
        : 'purple';
      try {
        localStorage.setItem(accentStorageKey, accent);
      } catch {}
      apply();
      return;
    }
    const button = event.target.closest('[data-theme-choice]');
    if (!button) return;
    preference = valid.has(button.dataset.themeChoice) ? button.dataset.themeChoice : 'system';
    try {
      localStorage.setItem(storageKey, preference);
    } catch {
      // Keep the selected appearance active for this page even without storage.
    }
    apply();
  });
})();
