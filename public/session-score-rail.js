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

// Columns stay mounted, but only the selected view participates in native scrolling.
// Temporarily lay out both sets for the selector's controlled slide.
export function mountSessionScoreRail(section) {
  const rail = section?.querySelector('.session-score-rail');
  if (!rail) return { toggle() {}, dispose() {} };
  const table = rail.querySelector('table');
  const picker = section.querySelector('.session-scores-switch');
  const buttons = picker.querySelectorAll('button');
  const navigation = section.querySelector('[data-score-navigation]');
  const count = table.querySelectorAll('col.rail-game').length;
  let expanded = rail.dataset.expanded === 'true';
  let offset = 0;
  let frame = 0;
  let moving = false;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const rubberband = mountGameColumnRubberband(
    rail,
    () => expanded && !moving,
    () => motion.matches,
  );
  function setMoving(value) {
    moving = value;
    rail.dataset.transitioning = String(value);
  }
  function position() {
    cancelAnimationFrame(frame);
    setMoving(false);
    const width = rail.clientWidth;
    if (!width) return;
    const player = Math.min(192, width * 0.36);
    offset = width - player;
    const game = Math.max(width < 640 ? 48 : 104, offset / count);
    for (const [key, value] of Object.entries({
      player,
      points: offset * (23 / 64),
      rounds: offset * (17 / 64),
      money: offset * (24 / 64),
      game,
      total: width + game * count,
      summary: width,
      games: player + game * count,
    }))
      table.style.setProperty(`--rail-${key}`, `${value}px`);
    rail.scrollLeft = 0;
  }
  function toggle(next) {
    if (next === expanded && !moving) return;
    rubberband.reset();
    // The settled game view starts at native zero. Restore its equivalent
    // position in the combined layout before animating, including any game scroll.
    const start = rail.scrollLeft + (expanded && !moving ? offset : 0);
    expanded = next;
    rail.dataset.expanded = String(next);
    picker.dataset.expanded = String(next);
    for (const button of buttons)
      button.setAttribute('aria-pressed', String((button.dataset.scoresMode === 'games') === next));
    navigation.hidden = !next;
    cancelAnimationFrame(frame);
    const target = next ? offset : 0;
    if (motion.matches) {
      setMoving(false);
      rail.scrollLeft = 0;
      return;
    }
    setMoving(true);
    rail.scrollLeft = start;
    const duration =
      parseFloat(getComputedStyle(rail).getPropertyValue('--score-switch-duration')) || 280;
    const began = performance.now();
    function step(now) {
      const progress = Math.min(1, (now - began) / duration);
      rail.scrollLeft = start + (target - start) * (1 - (1 - progress) ** 3);
      if (progress < 1) frame = requestAnimationFrame(step);
      else {
        // Remove the other view from layout so rubber-banding hits the real
        // edge, rather than an artificial scroll offset within a wider table.
        setMoving(false);
        rail.scrollLeft = 0;
      }
    }
    frame = requestAnimationFrame(step);
  }
  const observer = new ResizeObserver(position);
  observer.observe(rail);
  // Block native gestures during the controlled transition.
  const blockDuringTransition = (event) => {
    if (moving) event.preventDefault();
  };
  rail.addEventListener('touchmove', blockDuringTransition, { passive: false });
  rail.addEventListener('wheel', blockDuringTransition, { passive: false });
  motion.addEventListener('change', position);
  position();
  return {
    toggle,
    dispose() {
      rubberband.dispose();
      cancelAnimationFrame(frame);
      setMoving(false);
      observer.disconnect();
      motion.removeEventListener('change', position);
      rail.removeEventListener('touchmove', blockDuringTransition);
      rail.removeEventListener('wheel', blockDuringTransition);
    },
  };
}
