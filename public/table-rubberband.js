// Native scrolling handles the interior; only game cells stretch at either edge.
export function mountGameColumnRubberband(rail, enabled, reduced) {
  let start,
    previous,
    distance = 0,
    timer;
  const set = (value) => rail.style?.setProperty('--rail-game-bounce', `${value}px`);
  const reset = () => {
    clearTimeout(timer);
    distance = 0;
    rail.dataset.bounceReturning = String(!reduced());
    set(0);
    timer = setTimeout(() => delete rail.dataset.bounceReturning, 340);
  };
  const stretch = (delta) => {
    clearTimeout(timer);
    delete rail.dataset.bounceReturning;
    distance += delta;
    set(Math.sign(distance) * 48 * (1 - Math.exp(-Math.abs(distance) / 120)));
  };
  const atEdge = (delta) => {
    const max = Math.max(0, rail.scrollWidth - rail.clientWidth);
    return (delta > 0 && rail.scrollLeft <= 1) || (delta < 0 && rail.scrollLeft >= max - 1);
  };
  const touchstart = (event) => {
    if (event.touches.length !== 1 || !enabled()) return;
    reset();
    start = previous = { x: event.touches[0].clientX, y: event.touches[0].clientY };
  };
  const touchmove = (event) => {
    if (!start || event.touches.length !== 1 || !enabled()) return;
    const point = event.touches[0],
      delta = point.clientX - previous.x;
    previous = { x: point.clientX, y: point.clientY };
    if (Math.abs(point.clientX - start.x) <= Math.abs(point.clientY - start.y)) return;
    if (atEdge(delta) || distance) {
      if (event.cancelable) event.preventDefault();
      if (distance && Math.sign(distance + delta) !== Math.sign(distance)) {
        distance = 0;
        set(0);
      } else stretch(delta);
    }
  };
  const touchend = () => {
    start = previous = null;
    reset();
  };
  const wheel = (event) => {
    if (!enabled() || Math.abs(event.deltaX) <= Math.abs(event.deltaY) || !atEdge(-event.deltaX))
      return;
    if (event.cancelable) event.preventDefault();
    stretch(-event.deltaX * 0.4);
    timer = setTimeout(reset, 90);
  };
  rail.addEventListener('touchstart', touchstart, { passive: true });
  rail.addEventListener('touchmove', touchmove, { passive: false });
  rail.addEventListener('touchend', touchend);
  rail.addEventListener('touchcancel', touchend);
  rail.addEventListener('wheel', wheel, { passive: false });
  return {
    reset,
    dispose() {
      clearTimeout(timer);
      set(0);
      delete rail.dataset.bounceReturning;
      for (const [name, listener] of Object.entries({
        touchstart,
        touchmove,
        touchend,
        touchcancel: touchend,
        wheel,
      }))
        rail.removeEventListener(name, listener);
    },
  };
}
