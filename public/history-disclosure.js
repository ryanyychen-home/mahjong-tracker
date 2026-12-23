// Keep the long history mounted until both its scroll position and height are safe to collapse.
export function enableHistoryDisclosure(root = document) {
  const doc = root.ownerDocument || root;
  const win = doc.defaultView;
  const transitions = new WeakMap();
  const click = (event) => {
    const summary = event.target.closest?.('.session-history > summary');
    if (!summary) return;
    event.preventDefault();
    const details = summary.parentElement;
    const previous = transitions.get(details);
    const expanded = !(previous?.expanded ?? details.open);
    const from = details.getBoundingClientRect().height;
    previous?.cancel();
    summary.setAttribute('aria-expanded', String(expanded));
    const motion = win.matchMedia('(prefers-reduced-motion: reduce)');
    if (motion.matches || !details.animate) {
      details.open = expanded;
      return;
    }
    const initial = { height: details.style.height, overflow: details.style.overflow };
    details.open = true;
    const box = win.getComputedStyle(details),
      heading = win.getComputedStyle(summary);
    const pixels = (style, key) => parseFloat(style[key]) || 0;
    const collapsed =
      summary.getBoundingClientRect().height +
      pixels(heading, 'marginTop') +
      pixels(heading, 'marginBottom') +
      pixels(box, 'paddingTop') +
      pixels(box, 'paddingBottom') +
      pixels(box, 'borderTopWidth') +
      pixels(box, 'borderBottomWidth');
    const to = expanded ? details.getBoundingClientRect().height : collapsed;
    const state = { expanded, frame: null, animation: null };
    const cleanup = () => {
      if (state.frame !== null) win.cancelAnimationFrame(state.frame);
      state.animation?.cancel();
      details.style.height = initial.height;
      details.style.overflow = initial.overflow;
      delete details.dataset.historyCollapsing;
      motion.removeEventListener('change', reduce);
      doc.removeEventListener('wheel', interrupted);
      doc.removeEventListener('touchmove', interrupted);
      if (transitions.get(details) === state) transitions.delete(details);
    };
    const finish = () => {
      if (transitions.get(details) !== state) return;
      details.open = expanded;
      cleanup();
    };
    const reduce = () => {
      if (motion.matches) finish();
    };
    const interrupted = () => {
      // User scrolling takes priority over an automated return to the collapsed page.
      summary.setAttribute('aria-expanded', 'true');
      cleanup();
    };
    state.cancel = cleanup;
    transitions.set(details, state);
    motion.addEventListener('change', reduce);
    details.style.overflow = 'hidden';
    details.style.height = `${from}px`;
    const animateHeight = () => {
      if (!details.isConnected) {
        cleanup();
        return;
      }
      if (!expanded) details.dataset.historyCollapsing = '';
      state.animation = details.animate([{ height: `${from}px` }, { height: `${to}px` }], {
        duration: 280,
        easing: 'ease-in-out',
        fill: 'forwards',
      });
      state.animation.onfinish = finish;
    };
    const scrolling = doc.scrollingElement || doc.documentElement;
    const target = Math.max(0, scrolling.scrollHeight - (from - to) - win.innerHeight);
    if (!expanded && win.scrollY > target + 1) {
      // Scroll first while the page retains its old height. Shrinking it first lets
      // the browser clamp scrollY instantly and causes the jump we're avoiding.
      details.style.height = `${from}px`;
      doc.addEventListener('wheel', interrupted, { passive: true });
      doc.addEventListener('touchmove', interrupted, { passive: true });
      const start = win.scrollY;
      let began;
      const scroll = (now) => {
        if (!details.isConnected) {
          cleanup();
          return;
        }
        began ??= now;
        const progress = Math.min(1, (now - began) / 320);
        const eased = progress * progress * (3 - 2 * progress);
        win.scrollTo(0, start + (target - start) * eased);
        if (progress < 1) state.frame = win.requestAnimationFrame(scroll);
        else {
          state.frame = null;
          animateHeight();
        }
      };
      state.frame = win.requestAnimationFrame(scroll);
    } else animateHeight();
  };
  root.addEventListener('click', click, true);
  return () => root.removeEventListener('click', click, true);
}

export function enableFloatingHistoryCollapse(doc = document) {
  const win = doc.defaultView;
  const button = doc.createElement('button');
  button.type = 'button';
  button.className = 'history-collapse-float';
  button.hidden = true;
  button.setAttribute('aria-controls', 'earlier-sessions');
  button.innerHTML =
    '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m5 12 5-5 5 5" stroke-linecap="round" stroke-linejoin="round"/></svg><span>收合較早牌局</span>';
  doc.body.append(button);
  let frame;
  const update = () => {
    frame = undefined;
    const details = doc.querySelector('.session-history');
    const summary = details?.querySelector('summary');
    button.hidden = !(
      details?.open &&
      summary?.getAttribute('aria-expanded') !== 'false' &&
      summary?.getBoundingClientRect().bottom < 0 &&
      !doc.querySelector('dialog[open]')
    );
  };
  const schedule = () => {
    if (frame === undefined) frame = win.requestAnimationFrame(update);
  };
  button.onclick = () => doc.querySelector('.session-history > summary')?.click();
  const observer = new win.MutationObserver(schedule);
  observer.observe(doc.body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['open', 'aria-expanded'],
  });
  win.addEventListener('scroll', schedule, { passive: true });
  win.addEventListener('resize', schedule);
  schedule();
  return () => {
    observer.disconnect();
    win.removeEventListener('scroll', schedule);
    win.removeEventListener('resize', schedule);
    if (frame !== undefined) win.cancelAnimationFrame(frame);
    button.remove();
  };
}
