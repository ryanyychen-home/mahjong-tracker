const controllers = new WeakMap();
const GAP = 8;
const PEEK = 18;
const PAGE = 4;

export function gameChoiceGeometry(width, count) {
  const peek = count > PAGE ? PEEK : 0;
  const stride = (width - peek * 2 + (peek ? 0 : GAP)) / Math.max(1, Math.min(PAGE, count));
  const logicalWidth = Math.max(width, count * stride - GAP);
  // Keep even extremely long imported sessions within browser layout limits.
  const physicalWidth = Math.min(logicalWidth, 8_000_000);
  return {
    width,
    count,
    peek,
    stride,
    chip: stride - GAP,
    logicalWidth,
    physicalWidth,
    max: Math.max(0, logicalWidth - width),
    scale: physicalWidth > width ? (logicalWidth - width) / (physicalWidth - width) : 1,
  };
}

export function gameChoiceScrollTarget(offset, direction, geometry) {
  const firstFull = Math.max(0, Math.ceil((offset - 0.75) / geometry.stride));
  const index = Math.max(0, Math.min(geometry.count - 1, firstFull + direction * PAGE));
  return Math.max(0, Math.min(geometry.max, index ? index * geometry.stride - geometry.peek : 0));
}

export function mountGameChoiceScroll(
  fieldset,
  renderItems,
  win = fieldset.ownerDocument.defaultView,
) {
  const viewport = fieldset.querySelector('[data-game-viewport]');
  const track = fieldset.querySelector('[data-game-track]');
  let geometry,
    first = -1,
    last = -1,
    frame = 0;
  const count = Number(fieldset.dataset.gameCount);
  const update = () => {
    frame = 0;
    if (!geometry) return;
    const native = Math.max(
      0,
      Math.min(geometry.physicalWidth - geometry.width, viewport.scrollLeft),
    );
    const offset = native * geometry.scale;
    const start = Math.max(0, Math.floor(offset / geometry.stride) - 4);
    const end = Math.min(count, start + 14);
    if (start !== first || end !== last) {
      const focused = track.querySelector(':focus')?.value;
      track.innerHTML = renderItems(fieldset, start, end - start);
      first = start;
      last = end;
      if (focused)
        track
          .querySelector(`[data-game-choice][value="${focused}"]`)
          ?.focus({ preventScroll: true });
    }
    for (const label of track.querySelectorAll('[data-game-index]')) {
      label.style.left = `${Number(label.dataset.gameIndex) * geometry.stride - offset + native}px`;
      label.style.width = `${geometry.chip}px`;
    }
    const previous = fieldset.querySelector('[data-game-scroll="-1"]');
    const next = fieldset.querySelector('[data-game-scroll="1"]');
    if (previous) previous.disabled = offset <= 1;
    if (next) next.disabled = offset >= geometry.max - 1;
  };
  const schedule = () => {
    if (!frame) frame = win.requestAnimationFrame(update);
  };
  const resize = () => {
    const width = viewport.clientWidth;
    if (!width || geometry?.width === width) return;
    const oldOffset = geometry ? Math.max(0, viewport.scrollLeft * geometry.scale) : 0;
    const index = geometry
      ? oldOffset
        ? (oldOffset + geometry.peek) / geometry.stride
        : 0
      : Number(fieldset.dataset.gameFirst);
    geometry = gameChoiceGeometry(width, count);
    track.style.width = `${geometry.physicalWidth}px`;
    first = -1;
    last = -1;
    if (frame) win.cancelAnimationFrame(frame);
    viewport.scrollLeft =
      Math.min(geometry.max, Math.max(0, index * geometry.stride - (index ? geometry.peek : 0))) /
      geometry.scale;
    update();
  };
  const scroll = (direction) => {
    resize();
    if (!geometry) return;
    const offset = Math.max(0, viewport.scrollLeft * geometry.scale);
    viewport.scrollTo({
      left: gameChoiceScrollTarget(offset, direction, geometry) / geometry.scale,
      behavior: win.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  };
  const keydown = (event) => {
    if (event.target !== viewport || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    scroll(event.key === 'ArrowLeft' ? -1 : 1);
  };
  viewport.addEventListener('scroll', schedule, { passive: true });
  viewport.addEventListener('keydown', keydown);
  const observer = new win.ResizeObserver(resize);
  observer.observe(viewport);
  resize();
  const control = {
    scroll,
    dispose() {
      observer.disconnect();
      win.cancelAnimationFrame(frame);
      viewport.removeEventListener('scroll', schedule);
      viewport.removeEventListener('keydown', keydown);
      controllers.delete(fieldset);
    },
  };
  controllers.set(fieldset, control);
  return control;
}

export function scrollGameChoices(fieldset, direction) {
  controllers.get(fieldset)?.scroll(direction);
}

export function enableGameChoiceScrolling(root, renderItems) {
  const doc = root.nodeType === 9 ? root : root.ownerDocument;
  const win = doc.defaultView;
  const active = new Map();
  const refresh = () => {
    for (const [fieldset, control] of active)
      if (!fieldset.isConnected) {
        control.dispose();
        active.delete(fieldset);
      }
    for (const fieldset of root.querySelectorAll('[data-game-selector]')) {
      if (!active.has(fieldset))
        active.set(fieldset, mountGameChoiceScroll(fieldset, renderItems, win));
    }
  };
  const observer = new win.MutationObserver(refresh);
  observer.observe(root, { childList: true, subtree: true });
  refresh();
  return () => {
    observer.disconnect();
    for (const control of active.values()) control.dispose();
    active.clear();
  };
}
