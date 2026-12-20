// A foreground greeting is decoration, never a gate in front of navigation.
export function createChristmasGreeting(
  doc = document,
  {
    now = () => Date.now(),
    schedule = (fn, ms) => doc.defaultView.setTimeout(fn, ms),
    cancel = (id) => doc.defaultView.clearTimeout(id),
    duration = 3500,
  } = {},
) {
  let firstRender = true;
  let until = 0;
  let timer;
  let unlockTimer;
  const heading = () => doc.querySelector('.welcome-heading');
  function stop() {
    firstRender = false;
    until = 0;
    cancel(timer);
    const el = heading();
    const wasActive = el?.classList.contains('is-christmas-greeting');
    el?.classList.remove('is-christmas-greeting');
    if (wasActive) {
      cancel(unlockTimer);
      const usual = el.querySelector('.welcome-usual-greeting');
      unlockTimer = schedule(() => usual?.removeAttribute('inert'), 420);
    }
  }
  function sync() {
    const el = heading();
    if (!el || doc.hidden || doc.documentElement.dataset.season !== 'christmas') {
      stop();
      firstRender = false;
      return;
    }
    if (firstRender) {
      firstRender = false;
      until = now() + duration;
    }
    cancel(timer);
    const remaining = until - now();
    el.classList.toggle('is-christmas-greeting', remaining > 0);
    if (remaining > 0) {
      cancel(unlockTimer);
      el.querySelector('.welcome-usual-greeting')?.setAttribute('inert', '');
    }
    if (remaining > 0) timer = schedule(stop, remaining);
  }
  function show() {
    firstRender = false;
    until = now() + duration;
    sync();
  }
  doc.addEventListener('visibilitychange', () => {
    if (doc.hidden) stop();
    else show();
  });
  function prepare() {
    cancel(timer);
    firstRender = true;
    until = 0;
  }
  function isActive() {
    return (
      !doc.hidden &&
      doc.documentElement.dataset.season === 'christmas' &&
      (firstRender || until > now())
    );
  }
  return { sync, show, prepare, isActive };
}
