// Both sets of columns stay mounted; only the viewport moves past the sticky identity.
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
      points: offset * 0.344,
      rounds: offset * 0.25,
      money: offset * 0.406,
      game,
      total: width + game * count,
    }))
      table.style.setProperty(`--rail-${key}`, `${value}px`);
    rail.scrollLeft = expanded ? offset : 0;
  }
  function boundScroll() {
    if (moving) return;
    // Gestures can explore games, but cannot cross the summary/detail boundary.
    if (!expanded) rail.scrollLeft = 0;
    else if (rail.scrollLeft < offset) rail.scrollLeft = offset;
  }
  function toggle(next) {
    expanded = next;
    rail.dataset.expanded = String(next);
    picker.dataset.expanded = String(next);
    for (const button of buttons)
      button.setAttribute('aria-pressed', String((button.dataset.scoresMode === 'games') === next));
    navigation.hidden = !next;
    cancelAnimationFrame(frame);
    const start = rail.scrollLeft;
    const target = next ? offset : 0;
    if (motion.matches) {
      rail.scrollLeft = target;
      setMoving(false);
      return;
    }
    setMoving(true);
    const duration =
      parseFloat(getComputedStyle(rail).getPropertyValue('--score-switch-duration')) || 280;
    const began = performance.now();
    function step(now) {
      const progress = Math.min(1, (now - began) / duration);
      rail.scrollLeft = start + (target - start) * (1 - (1 - progress) ** 3);
      if (progress < 1) frame = requestAnimationFrame(step);
      else setMoving(false);
    }
    frame = requestAnimationFrame(step);
  }
  const observer = new ResizeObserver(position);
  observer.observe(rail);
  rail.addEventListener('scroll', boundScroll);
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
      cancelAnimationFrame(frame);
      setMoving(false);
      observer.disconnect();
      motion.removeEventListener('change', position);
      rail.removeEventListener('scroll', boundScroll);
      rail.removeEventListener('touchmove', blockDuringTransition);
      rail.removeEventListener('wheel', blockDuringTransition);
    },
  };
}
