// A busy control keeps its dimensions and accessible name while the server works.
export function pendingControl(control) {
  if (!control) return () => {};
  const disabled = control.disabled;
  const busy = control.getAttribute('aria-busy');
  control.disabled = true;
  control.setAttribute('aria-busy', 'true');
  let restored = false;
  return () => {
    if (restored) return;
    restored = true;
    control.disabled = disabled;
    if (busy === null) control.removeAttribute('aria-busy');
    else control.setAttribute('aria-busy', busy);
  };
}

const confirmations = new WeakMap();
export function confirmControl(element) {
  if (!element) return;
  clearTimeout(confirmations.get(element));
  element.classList.add('is-confirmed');
  confirmations.set(
    element,
    setTimeout(() => {
      element.classList.remove('is-confirmed');
      confirmations.delete(element);
    }, 900),
  );
}

const expansions = new WeakMap();
export function revealResize(element, fromHeight) {
  if (!element) return;
  expansions.get(element)?.cancel();
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !element.animate) return;
  const height = element.getBoundingClientRect().height;
  if (!fromHeight || Math.abs(height - fromHeight) < 1) return;
  const animation = element.animate(
    [
      { height: `${fromHeight}px`, overflow: 'clip' },
      { height: `${height}px`, overflow: 'clip' },
    ],
    { duration: 180, easing: 'ease-out' },
  );
  expansions.set(element, animation);
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const stop = () => {
    if (motion.matches) animation.cancel();
  };
  motion.addEventListener('change', stop);
  const cleanup = () => {
    motion.removeEventListener('change', stop);
    if (expansions.get(element) === animation) expansions.delete(element);
  };
  animation.addEventListener('finish', cleanup, { once: true });
  animation.addEventListener('cancel', cleanup, { once: true });
}

export function enableInlineReveals(root) {
  const transitions = new WeakMap();
  root.addEventListener(
    'click',
    (event) => {
      const summary = event.target.closest?.('summary');
      const details = summary?.parentElement;
      if (
        !details?.matches('.player-note-section,.companion-roles') ||
        details.hasAttribute('data-desktop-open')
      )
        return;
      event.preventDefault();
      const previous = transitions.get(details);
      const expanded = !(previous?.expanded ?? details.open);
      const from = details.getBoundingClientRect().height;
      previous?.cancel();
      const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
      summary.setAttribute('aria-expanded', String(expanded));
      if (motion.matches || !details.animate) {
        details.open = expanded;
        return;
      }
      const overflow = details.style.overflow;
      // Never close details to measure it: shrinking the document even briefly can
      // move the scroll position. The summary plus its box spacing is the closed height.
      details.open = true;
      const box = window.getComputedStyle(details);
      const heading = window.getComputedStyle(summary);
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
      details.style.overflow = 'hidden';
      const animation = details.animate([{ height: `${from}px` }, { height: `${to}px` }], {
        duration: 180,
        easing: 'ease-in-out',
        fill: 'forwards',
      });
      const cleanup = () => {
        motion.removeEventListener('change', reduce);
        details.style.overflow = overflow;
        animation.cancel();
        transitions.delete(details);
      };
      const finish = () => {
        if (transitions.get(details)?.animation !== animation) return;
        details.open = expanded;
        cleanup();
      };
      const reduce = () => {
        if (motion.matches) finish();
      };
      transitions.set(details, { expanded, animation, cancel: cleanup });
      animation.onfinish = finish;
      motion.addEventListener('change', reduce);
    },
    true,
  );
}

// Reveal the existing content with a height mask; reverse smoothly on rapid taps.
export function enableCollapsible(button, content, duration = 280) {
  const view = content.ownerDocument?.defaultView || window;
  const motion = view.matchMedia?.('(prefers-reduced-motion: reduce)');
  const initialOverflow = content.style?.overflow || '';
  let expanded = !content.hidden;
  let animation;
  let removeMotionListener = () => {};
  const settle = () => {
    content.hidden = !expanded;
    animation?.cancel();
    animation = null;
    if (content.style) content.style.overflow = initialOverflow;
    removeMotionListener();
  };
  const toggle = () => {
    const from = content.hidden ? 0 : content.getBoundingClientRect?.().height || 0;
    animation?.cancel();
    removeMotionListener();
    expanded = !expanded;
    button.setAttribute('aria-expanded', String(expanded));
    content.inert = !expanded;
    content.hidden = false;
    if (motion?.matches || !content.animate || !content.getBoundingClientRect) {
      settle();
      return;
    }
    // Overflow is not reliably applied as an animated property in Safari.
    // Keep clipping active for every frame rather than putting it in keyframes.
    if (content.style) content.style.overflow = 'hidden';
    const to = expanded ? content.scrollHeight : 0;
    const current = content.animate([{ height: `${from}px` }, { height: `${to}px` }], {
      duration,
      easing: 'ease-in-out',
      fill: 'forwards',
    });
    animation = current;
    current.onfinish = () => {
      if (animation === current) settle();
    };
    const reduce = () => {
      if (motion.matches) settle();
    };
    motion?.addEventListener('change', reduce);
    removeMotionListener = () => motion?.removeEventListener('change', reduce);
  };
  button.onclick = toggle;
  return () => {
    if (button.onclick === toggle) button.onclick = null;
    settle();
  };
}
