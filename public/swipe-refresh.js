export function enableSwipeRefresh(refresh) {
  const indicator = document.createElement('div');
  indicator.className = 'swipe-refresh';
  indicator.hidden = true;
  indicator.setAttribute('role', 'status');
  indicator.setAttribute('aria-live', 'polite');
  document.body.append(indicator);
  let gesture = null,
    busy = false;
  const reset = () => {
    gesture = null;
    if (!busy) indicator.hidden = true;
  };
  document.addEventListener(
    'touchstart',
    (event) => {
      if (
        busy ||
        event.touches.length !== 1 ||
        document.querySelector('dialog[open]') ||
        event.target.closest('input,textarea,select,[contenteditable="true"]')
      ) {
        reset();
        return;
      }
      const point = event.touches[0];
      gesture = {
        x: point.clientX,
        y: point.clientY,
        edge:
          window.scrollY <= 2
            ? 'top'
            : window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2
              ? 'bottom'
              : null,
        ready: false,
      };
    },
    { passive: true },
  );
  document.addEventListener(
    'touchmove',
    (event) => {
      if (!gesture || !gesture.edge || busy) return;
      if (event.touches.length !== 1) {
        reset();
        return;
      }
      const point = event.touches[0],
        dy = point.clientY - gesture.y,
        dx = point.clientX - gesture.x;
      if (Math.abs(dx) > Math.abs(dy)) {
        reset();
        return;
      }
      // Short pages allow either edge gesture; long pages only refresh beyond an edge.
      if (document.documentElement.scrollHeight <= window.innerHeight + 2)
        gesture.edge = dy > 0 ? 'top' : 'bottom';
      if ((gesture.edge === 'top' && dy <= 0) || (gesture.edge === 'bottom' && dy >= 0)) {
        reset();
        return;
      }
      if (event.cancelable) event.preventDefault();
      gesture.ready = Math.abs(dy) >= 96;
      indicator.dataset.edge = gesture.edge;
      indicator.textContent = gesture.ready ? '放開以重新整理' : '繼續滑動以重新整理';
      indicator.hidden = Math.abs(dy) < 12;
    },
    { passive: false },
  );
  document.addEventListener(
    'touchend',
    async () => {
      if (!gesture?.ready) {
        reset();
        return;
      }
      gesture = null;
      busy = true;
      indicator.hidden = false;
      indicator.textContent = '正在重新整理…';
      try {
        await refresh();
        indicator.hidden = true;
      } catch {
        indicator.textContent = '無法重新整理，請稍後再試。';
        setTimeout(() => {
          indicator.hidden = true;
        }, 1800);
      } finally {
        busy = false;
      }
    },
    { passive: true },
  );
  document.addEventListener('touchcancel', reset, { passive: true });
}
