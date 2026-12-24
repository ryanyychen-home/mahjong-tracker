// WebKit has no PWA API for disabling history gestures. Cancel their initial
// touch only in the outer 16 CSS pixels; all touches farther in stay native.
export const EDGE_NAVIGATION_WIDTH = 16;

export function enableEdgeNavigationGuard(doc = document, win = window) {
  const display = win.matchMedia('(display-mode: standalone)');
  let listening = false;
  const guard = (event) => {
    if (!event.cancelable || event.touches.length !== 1 || (win.visualViewport?.scale ?? 1) !== 1)
      return;
    const width = doc.documentElement.clientWidth || win.innerWidth;
    const x = event.touches[0].clientX;
    if (
      width > EDGE_NAVIGATION_WIDTH * 2 &&
      x >= 0 &&
      x <= width &&
      (x <= EDGE_NAVIGATION_WIDTH || x >= width - EDGE_NAVIGATION_WIDTH)
    )
      event.preventDefault();
  };
  const options = { capture: true, passive: false };
  const sync = () => {
    const installed = display.matches || win.navigator.standalone === true;
    if (installed === listening) return;
    listening = installed;
    if (listening) doc.addEventListener('touchstart', guard, options);
    else doc.removeEventListener('touchstart', guard, options);
  };
  sync();
  display.addEventListener('change', sync);
  return () => {
    display.removeEventListener('change', sync);
    if (listening) doc.removeEventListener('touchstart', guard, options);
    listening = false;
  };
}
