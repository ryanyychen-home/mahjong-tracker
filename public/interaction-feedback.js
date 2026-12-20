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
  const clicked = new WeakMap();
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
      clicked.set(details, details.getBoundingClientRect().height);
    },
    true,
  );
  root.addEventListener(
    'toggle',
    (event) => {
      const details = event.target;
      const fromHeight = clicked.get(details);
      clicked.delete(details);
      if (details.open && fromHeight) revealResize(details, fromHeight);
    },
    true,
  );
}
