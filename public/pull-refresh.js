// CSS pixels of finger travel. Safari does not expose its own trigger distance.
export const PULL_REFRESH_THRESHOLD = 90;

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
  const icon = indicator.querySelector('svg');
  let gesture = null,
    busy = false,
    hideTimer,
    suppressClickUntil = 0;
  const atTop = () => (win.scrollY || doc.scrollingElement?.scrollTop || 0) <= 0;
  const paint = (distance, refreshing = false) => {
    const progress = Math.min(1, distance / PULL_REFRESH_THRESHOLD);
    root.style.setProperty('--pull-offset', `${Math.min(80, distance * 0.6)}px`);
    indicator.hidden = false;
    indicator.style.opacity = String(Math.min(1, distance / 25));
    icon.style.transform = `rotate(${progress * 300}deg)`;
    indicator.classList.toggle('is-refreshing', refreshing);
    const text = refreshing
      ? '正在重新整理…'
      : progress === 1
        ? '放開以重新整理'
        : '下拉以重新整理';
    if (label.textContent !== text) label.textContent = text;
  };
  const reset = () => {
    gesture = null;
    root.classList.remove('pull-refresh-dragging');
    root.style.setProperty('--pull-offset', '0px');
    indicator.style.opacity = '0';
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      if (gesture || busy) return;
      root.classList.remove('pull-refresh-active');
      indicator.hidden = true;
      indicator.classList.remove('is-refreshing');
    }, 180);
  };
  const blockedTarget = (target) => {
    if (
      target.closest(
        'input,textarea,select,button,a,label,summary,form,[contenteditable],[role="button"],[data-quote-viewport]',
      )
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
      reset();
      if (
        event.touches.length !== 1 ||
        !atTop() ||
        doc.querySelector('dialog[open]') ||
        [...(doc.querySelectorAll?.('form[data-dirty="true"]') || [])].some(
          (form) => !form.closest('dialog') || form.closest('dialog').open,
        ) ||
        (win.visualViewport?.scale || 1) !== 1 ||
        blockedTarget(event.target)
      )
        return;
      const touch = event.touches[0];
      gesture = {
        id: touch.identifier,
        x: touch.clientX,
        y: touch.clientY,
        distance: 0,
        claimed: false,
      };
      clearTimeout(hideTimer);
      root.classList.add('pull-refresh-active');
    },
    { passive: true },
  );
  listen(
    'touchmove',
    (event) => {
      if (!gesture || busy) return;
      if (event.touches.length !== 1 || !atTop() || doc.querySelector('dialog[open]')) {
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
      root.classList.add('pull-refresh-dragging');
      paint(gesture.distance);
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
        gesture.claimed && !event.touches.length && atTop() && distance >= PULL_REFRESH_THRESHOLD;
      if (gesture.claimed) suppressClickUntil = Date.now() + 350;
      if (!trigger) {
        reset();
        return;
      }
      busy = true;
      gesture = null;
      root.classList.remove('pull-refresh-dragging');
      paint(80, true);
      Promise.resolve()
        .then(onRefresh)
        .catch(onError)
        .finally(() => {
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
      if (Date.now() < suppressClickUntil) {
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
    clearTimeout(hideTimer);
    root.classList.remove('pull-refresh-active', 'pull-refresh-dragging');
    root.style.removeProperty('--pull-offset');
    indicator.hidden = true;
  };
}
