const selectors = '.ranking-tabs, .app-icon-options, .chart-range-presets';
const selectedSelector = 'button[aria-selected="true"], button[aria-pressed="true"]';
const easing = 'cubic-bezier(0.2, 0.7, 0.2, 1)';

// Capture the old indicator before handlers replace a tab group during an SPA render.
// Only deliberate selections animate; opening panels, loading and resizing do not.
export function enableTabIndicators(root = document) {
  const doc = root.ownerDocument || root;
  const win = doc.defaultView;
  const motion = win.matchMedia('(prefers-reduced-motion: reduce)');
  const pending = new Map();
  const indicators = new Map();
  let frame;
  const key = (group) =>
    `${[...group.classList].filter((name) => name !== 'has-sliding-indicator').join(' ')}:${group.getAttribute('aria-label') || group.id}`;
  const identity = (button) => button.id || button.textContent.trim();
  const bounds = (element, group) => {
    const rect = element.getBoundingClientRect();
    const outer = group.getBoundingClientRect();
    return {
      x: rect.left - outer.left - group.clientLeft + group.scrollLeft,
      y: rect.top - outer.top - group.clientTop + group.scrollTop,
      width: rect.width,
      height: rect.height,
    };
  };
  function remember(event) {
    if (
      event.type === 'keydown' &&
      !['ArrowLeft', 'ArrowRight', 'Home', 'End', 'Enter', ' '].includes(event.key)
    )
      return;
    const button = event.target.closest?.('button');
    const group = button?.closest(selectors);
    const selected = group?.querySelector(selectedSelector);
    if (!group || !selected || button.disabled) return;
    const indicator = indicators.get(group)?.element;
    pending.set(key(group), {
      ...bounds(indicator || selected, group),
      selected: identity(selected),
      at: win.performance.now(),
    });
  }
  function update() {
    frame = undefined;
    for (const [group, state] of indicators) {
      if (!group.isConnected) {
        state.animation?.cancel();
        resize.unobserve(group);
        indicators.delete(group);
      }
    }
    for (const group of root.querySelectorAll(selectors)) {
      const selected = group.querySelector(selectedSelector);
      if (!selected || !group.getClientRects().length) continue;
      const target = bounds(selected, group);
      if (!target.width || !target.height) continue;
      let state = indicators.get(group);
      if (!state) {
        const element = doc.createElement('span');
        element.className = 'tab-selection-indicator';
        element.setAttribute('aria-hidden', 'true');
        group.classList.add('has-sliding-indicator');
        group.append(element);
        state = { element };
        indicators.set(group, state);
        resize.observe(group);
      }
      const { element } = state;
      // Layout follows the current button exactly, including variable-width labels.
      Object.assign(element.style, {
        left: `${target.x}px`,
        top: `${target.y}px`,
        width: `${target.width}px`,
        height: `${target.height}px`,
        borderRadius: win.getComputedStyle(selected).borderRadius,
      });
      const previous = pending.get(key(group));
      if (previous && previous.selected !== identity(selected)) {
        pending.delete(key(group));
        state.animation?.cancel();
        if (!motion.matches && win.performance.now() - previous.at < 1200 && element.animate) {
          state.animation = element.animate(
            [
              {
                transform: `translate(${previous.x - target.x}px, ${previous.y - target.y}px) scale(${previous.width / target.width}, ${previous.height / target.height})`,
              },
              { transform: 'translate(0, 0) scale(1, 1)' },
            ],
            { duration: 220, easing },
          );
        }
      }
    }
    for (const [id, entry] of pending)
      if (win.performance.now() - entry.at >= 1200) pending.delete(id);
  }
  function schedule() {
    if (frame === undefined) frame = win.requestAnimationFrame(update);
  }
  const resize = new win.ResizeObserver(schedule);
  const observer = new win.MutationObserver(schedule);
  observer.observe(root === doc ? doc.body : root, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['aria-selected', 'aria-pressed', 'hidden', 'open'],
  });
  root.addEventListener('pointerdown', remember, true);
  root.addEventListener('keydown', remember, true);
  const reduceMotion = () => {
    if (motion.matches) {
      pending.clear();
      for (const state of indicators.values()) state.animation?.cancel();
    }
    schedule();
  };
  motion.addEventListener('change', reduceMotion);
  doc.fonts?.addEventListener('loadingdone', schedule);
  schedule();
  return () => {
    observer.disconnect();
    resize.disconnect();
    if (frame !== undefined) win.cancelAnimationFrame(frame);
    root.removeEventListener('pointerdown', remember, true);
    root.removeEventListener('keydown', remember, true);
    motion.removeEventListener('change', reduceMotion);
    doc.fonts?.removeEventListener('loadingdone', schedule);
    for (const [group, state] of indicators) {
      state.animation?.cancel();
      state.element.remove();
      group.classList.remove('has-sliding-indicator');
    }
  };
}
