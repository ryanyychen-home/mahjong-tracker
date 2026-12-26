// Keep seasonal background effects running, but dim their layers during page movement.
export function enableScrollSnowDimming(doc = document) {
  const view = doc.defaultView;
  const root = doc.documentElement;
  let timer;
  const reset = () => {
    view.clearTimeout(timer);
    root.classList.remove('is-page-scrolling');
  };
  const scroll = () => {
    if (doc.querySelector('dialog[open]')) return;
    root.classList.add('is-page-scrolling');
    view.clearTimeout(timer);
    timer = view.setTimeout(reset, 160);
  };
  view.addEventListener('scroll', scroll, { passive: true });
  view.addEventListener('blur', reset);
  return () => {
    view.removeEventListener('scroll', scroll);
    view.removeEventListener('blur', reset);
    reset();
  };
}
