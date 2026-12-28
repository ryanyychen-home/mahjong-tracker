// CSS pixels of finger travel. Safari does not expose its own trigger distance.
export const PULL_REFRESH_THRESHOLD = 90;
const SETTLE_MS = 220;
const pullOffset = (distance) => 96 * (1 - Math.exp(-distance / 105));

export function enablePullToRefresh(
  doc = document,
  win = window,
  onRefresh = () => win.location.reload(),
  onError = () => {},
) {
  const controller = new AbortController();
  const root = doc.documentElement;
  const indicator = doc.querySelector('[data-pull-refresh]');
  const label = indicator.querySelector('[data-pull-label]');
  root.classList.add('pull-refresh-enabled');
  let gesture = null,
    busy = false,
    hideTimer,
    frame,
    suppressClickUntil = 0;
  const atTop = () => (win.scrollY ?? doc.scrollingElement?.scrollTop ?? 0) <= 1;
  const canPull = () =>
    !doc.querySelector('dialog[open]') && (win.visualViewport?.scale ?? 1) === 1;
  const canRefresh = () =>
    canPull() &&
    ![...doc.querySelectorAll('form[data-dirty="true"]')].some((form) => !form.closest('dialog'));
  const clearFrame = () => {
    if (frame !== undefined) win.cancelAnimationFrame(frame);
    frame = undefined;
  };
  const paint = (distance, refreshing = false) => {
    const progress = Math.min(1, distance / PULL_REFRESH_THRESHOLD);
    root.style.setProperty('--pull-offset', `${pullOffset(distance)}px`);
    indicator.style.setProperty('--pull-angle', `${progress * 360}deg`);
    indicator.hidden = false;
    indicator.style.opacity = '1';
    indicator.classList.toggle('is-ready', !refreshing && progress === 1);
    indicator.classList.toggle('is-refreshing', refreshing);
    const text = refreshing
      ? '正在重新整理…'
      : progress === 1
        ? '放開以重新整理'
        : '下拉以重新整理';
    if (label.textContent !== text) label.textContent = text;
  };
  const reset = () => {
    clearFrame();
    if (gesture?.claimed) suppressClickUntil = Date.now() + 350;
    gesture = null;
    root.classList.remove('pull-refresh-dragging');
    root.style.setProperty('--pull-offset', '0px');
    indicator.style.opacity = '0';
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      if (busy) return;
      root.classList.remove('pull-refresh-active');
      indicator.hidden = true;
      indicator.classList.remove('is-refreshing', 'is-ready');
    }, SETTLE_MS);
  };
  const blockedTarget = (target) => {
    if (target.closest('input,textarea,select,label,form,[contenteditable]')) return true;
    // Content controls still support vertical pulls. Only claim a downward drag;
    // ordinary taps work, and claimed gestures suppress the resulting click.
    // Keep navigation outside page content out of the refresh gesture.
    if (
      target.closest('button,a,summary,[role="button"]') &&
      !target.closest('#app,.session-card,.history-card')
    )
      return true;
    for (let el = target; el && el !== doc.body && el !== root; el = el.parentElement) {
      const style = win.getComputedStyle(el);
      if (/(auto|scroll)/.test(style.overflowY) && el.scrollHeight > el.clientHeight + 1)
        return true;
      if (/(auto|scroll)/.test(style.overflowX) && el.scrollWidth > el.clientWidth + 1) return true;
    }
    return false;
  };
  const listen = (name, callback, options = {}) =>
    doc.addEventListener(name, callback, { ...options, signal: controller.signal });
  listen(
    'touchstart',
    (event) => {
      if (busy) return;
      if (gesture) reset();
      if (event.defaultPrevented) return;
      if (event.touches.length === 1) suppressClickUntil = 0;
      if (event.touches.length !== 1 || !atTop() || !canRefresh() || blockedTarget(event.target))
        return;
      const touch = event.touches[0];
      // Leave edge-originating gestures entirely to Safari's native history.
      const width = root.clientWidth || win.innerWidth;
      if (width && (touch.clientX <= 20 || touch.clientX >= width - 20)) return;
      gesture = {
        id: touch.identifier,
        x: touch.clientX,
        y: touch.clientY,
        distance: 0,
        claimed: false,
      };
    },
    { passive: true },
  );
  listen(
    'touchmove',
    (event) => {
      if (!gesture || busy) return;
      if (event.touches.length !== 1 || !atTop() || !canPull()) {
        reset();
        return;
      }
      const touch = event.touches[0];
      if (touch.identifier !== gesture.id) {
        reset();
        return;
      }
      const dy = touch.clientY - gesture.y,
        dx = Math.abs(touch.clientX - gesture.x);
      if (!gesture.claimed && (dy < -6 || (dx > 8 && dx > dy))) {
        reset();
        return;
      }
      if (!gesture.claimed && dy < 8) return;
      if (!event.cancelable) {
        reset();
        return;
      }
      event.preventDefault();
      gesture.claimed = true;
      gesture.distance = Math.max(0, dy);
      clearTimeout(hideTimer);
      root.classList.add('pull-refresh-active', 'pull-refresh-dragging');
      if (frame === undefined) {
        frame = win.requestAnimationFrame(() => {
          frame = undefined;
          if (!gesture) return;
          paint(gesture.distance);
        });
      }
    },
    { passive: false },
  );
  listen(
    'touchend',
    (event) => {
      if (!gesture || busy) return;
      const touch = [...event.changedTouches].find((t) => t.identifier === gesture.id);
      const distance = touch ? Math.max(0, touch.clientY - gesture.y) : gesture.distance;
      const trigger =
        gesture.claimed &&
        !event.touches.length &&
        atTop() &&
        canRefresh() &&
        distance >= PULL_REFRESH_THRESHOLD;
      if (gesture.claimed) suppressClickUntil = Date.now() + 350;
      if (!trigger) {
        reset();
        return;
      }
      busy = true;
      clearFrame();
      gesture = null;
      root.classList.remove('pull-refresh-dragging');
      paint(PULL_REFRESH_THRESHOLD, true);
      Promise.resolve()
        .then(onRefresh)
        .catch(onError)
        .finally(() => {
          if (controller.signal.aborted) return;
          busy = false;
          reset();
        });
    },
    { passive: true },
  );
  listen(
    'touchcancel',
    () => {
      if (!busy) reset();
    },
    { passive: true },
  );
  listen(
    'click',
    (event) => {
      if (event.detail > 0 && Date.now() < suppressClickUntil) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    },
    { capture: true },
  );
  listen('visibilitychange', () => {
    if (doc.hidden && !busy) reset();
  });
  return () => {
    controller.abort();
    clearFrame();
    clearTimeout(hideTimer);
    root.classList.remove('pull-refresh-enabled', 'pull-refresh-active', 'pull-refresh-dragging');
    root.style.removeProperty('--pull-offset');
    indicator.hidden = true;
  };
}
