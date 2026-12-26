// Fireworks belong to the lobby introduction, never behind the results/cards.
export function enableNewYearFireworksBounds(doc = document) {
  const view = doc.defaultView;
  const layer = doc.querySelector('.newyear-fireworks');
  if (!layer || doc.documentElement.dataset.season !== 'newyear') return () => {};
  const app = doc.querySelector('#app');
  let frame;
  const update = () => {
    frame = undefined;
    const intro = app?.querySelector('.welcome-intro');
    const firstCard = app?.querySelector('.session-card, .history-card');
    const edge = intro
      ? (firstCard?.getBoundingClientRect().top ?? intro.getBoundingClientRect().bottom)
      : 0;
    const height = Math.floor(Math.max(0, Math.min(view.innerHeight, edge)));
    const value = `${height}px`;
    if (layer.style.height !== value) layer.style.height = value;
  };
  const schedule = () => {
    if (frame === undefined) frame = view.requestAnimationFrame(update);
  };
  const mutations = new view.MutationObserver(schedule);
  mutations.observe(app || doc.body, { childList: true, subtree: true });
  const resize = view.ResizeObserver ? new view.ResizeObserver(schedule) : null;
  if (app) resize?.observe(app);
  const header = doc.querySelector('header');
  if (header) resize?.observe(header);
  view.addEventListener('scroll', schedule, { passive: true });
  view.addEventListener('resize', schedule, { passive: true });
  view.addEventListener('pageshow', schedule);
  update();
  return () => {
    mutations.disconnect();
    resize?.disconnect();
    view.removeEventListener('scroll', schedule);
    view.removeEventListener('resize', schedule);
    view.removeEventListener('pageshow', schedule);
    if (frame !== undefined) view.cancelAnimationFrame(frame);
    layer.style.removeProperty('height');
  };
}
