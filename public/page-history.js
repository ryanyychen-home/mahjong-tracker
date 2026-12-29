// Keep native history entries independent, including two visits to the same URL.
const metadata = '__mahjongPage';
const pageScrollPosition = (win) => {
  const body = win.document.body;
  return body.style.position === 'fixed'
    ? { x: -(parseFloat(body.style.left) || 0), y: -(parseFloat(body.style.top) || 0) }
    : { x: win.scrollX, y: win.scrollY };
};

// Installed apps remember subtab reading positions for this visit; browsers start at the top.
export function createSubtabScroll({ win = window } = {}) {
  const positions = new Map();
  const installed = () => win.document.documentElement.dataset.appDisplay === 'standalone';
  let scope,
    revision = 0;
  const remember = (view) => {
    if (view && installed()) positions.set(view, pageScrollPosition(win));
  };
  const reset = (nextScope) => {
    scope = nextScope;
    positions.clear();
    ++revision;
  };
  return {
    remember,
    reset,
    enter(nextScope) {
      if (scope !== nextScope) reset(nextScope);
      else ++revision;
    },
    switchTo(from, to, update) {
      if (from === to) return update();
      remember(from);
      const target = (installed() && positions.get(to)) || { x: 0, y: 0 };
      const visit = ++revision;
      update();
      const restore = () => {
        if (visit !== revision) return;
        win.scrollTo({ left: target.x, top: target.y, behavior: 'instant' });
      };
      restore();
      win.requestAnimationFrame(() => {
        restore();
        if (visit === revision) win.requestAnimationFrame(restore);
      });
    },
  };
}

export function createPageHistory({ win = window, capture, limit = 8 }) {
  const history = win.history;
  const entries = new Map();
  const url = () => win.location.pathname + win.location.search + win.location.hash;
  let serial = 0;
  const key = () => `${Date.now().toString(36)}-${++serial}`;
  const stateWith = (state, page) => ({ ...(state || {}), [metadata]: page });
  const position = () => pageScrollPosition(win);
  const initial = history.state?.[metadata] || { key: key(), x: 0, y: 0 };
  history.replaceState(stateWith(history.state, initial), '', url());
  history.scrollRestoration = 'manual';
  let current = { key: initial.key, url: url(), scroll: { x: initial.x || 0, y: initial.y || 0 } };
  const remember = () => {
    current.scroll = position();
    const snapshot = capture();
    if (snapshot) current.snapshot = { ...snapshot, url: current.url };
    entries.delete(current.key);
    entries.set(current.key, current);
    while (entries.size > limit) entries.delete(entries.keys().next().value);
  };
  const scroll = () => {
    current.scroll = position();
  };
  win.addEventListener('scroll', scroll, { passive: true });
  const persist = () => {
    remember();
    history.replaceState(
      stateWith(history.state, { key: current.key, ...current.scroll }),
      '',
      url(),
    );
  };
  win.addEventListener('pagehide', persist);
  return {
    pushState(state, _, destination) {
      remember();
      history.replaceState(
        stateWith(history.state, { key: current.key, ...current.scroll }),
        '',
        url(),
      );
      const page = { key: key(), x: 0, y: 0 };
      history.pushState(stateWith(state, page), '', destination);
      current = { key: page.key, url: url(), scroll: { x: 0, y: 0 } };
    },
    replaceState(state, _, destination) {
      history.replaceState(
        stateWith(state, { key: current.key, ...current.scroll }),
        '',
        destination,
      );
      current.url = url();
    },
    restore() {
      const page = history.state?.[metadata];
      if (page?.key === current.key && url() === current.url) return { changed: false };
      remember();
      const saved = page || { key: key(), x: 0, y: 0 };
      if (!page) history.replaceState(stateWith(history.state, saved), '', url());
      current = entries.get(saved.key) || {
        key: saved.key,
        url: url(),
        scroll: { x: saved.x || 0, y: saved.y || 0 },
      };
      return {
        changed: true,
        snapshot: current.snapshot?.url === url() ? current.snapshot : null,
        scroll: current.scroll,
      };
    },
    restoreScroll(scroll = current.scroll, after) {
      const active = current,
        href = url();
      const apply = () => {
        if (current !== active || url() !== href) return;
        after?.();
        win.scrollTo({ left: scroll.x, top: scroll.y, behavior: 'instant' });
      };
      win.requestAnimationFrame(() => {
        apply();
        win.requestAnimationFrame(apply);
      });
    },
    dispose() {
      win.removeEventListener('scroll', scroll);
      win.removeEventListener('pagehide', persist);
    },
  };
}
