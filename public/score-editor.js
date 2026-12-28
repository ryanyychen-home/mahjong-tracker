const ROW_MOTION_MS = 340;
const ROW_COLLAPSE_EASING = 'cubic-bezier(.3333333333,0,.6666666667,1)';
const ROW_EXPAND_EASING = 'cubic-bezier(.22,.75,.25,1)';

// Animate the actual layout height so nearby records move with the editor.
const origins = new WeakMap();
const running = new WeakMap();
const scrollJobs = new WeakMap();

function captureResultValue(row) {
  const value = row.querySelector('.range-result-heading > span');
  if (!value) return;
  const box = row.getBoundingClientRect(),
    rect = value.getBoundingClientRect();
  return { content: value.cloneNode(true), left: rect.left - box.left, top: rect.top - box.top };
}

function fadeResultValue(row) {
  const value = row.querySelector('.range-result-heading > span');
  if (
    !value?.animate ||
    row.ownerDocument.defaultView.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
    return;
  value.animate([{ opacity: 0 }, { opacity: 1 }], {
    duration: 180,
    delay: 60,
    fill: 'backwards',
    easing: 'ease-out',
  });
}

function fadeEditingValue(editor, value) {
  const win = editor.ownerDocument.defaultView;
  if (!value || !editor.animate || win.matchMedia('(prefers-reduced-motion: reduce)').matches)
    return;
  const ghost = value.content,
    style = win.getComputedStyle(editor);
  ghost.classList.add('score-value-ghost');
  ghost.setAttribute('aria-hidden', 'true');
  Object.assign(ghost.style, {
    position: 'absolute',
    left: `${value.left - (parseFloat(style.borderLeftWidth) || 0)}px`,
    top: `${value.top - (parseFloat(style.borderTopWidth) || 0)}px`,
    whiteSpace: 'nowrap',
    pointerEvents: 'none',
  });
  editor.append(ghost);
  const animation = ghost.animate([{ opacity: 1 }, { opacity: 0 }], {
    duration: 160,
    fill: 'forwards',
    easing: 'ease-out',
  });
  animation.finished.then(
    () => ghost.remove(),
    () => ghost.remove(),
  );
}

function scoreSurface(source) {
  return {
    content: source.cloneNode(true),
    background: source.ownerDocument.defaultView.getComputedStyle(source).backgroundColor,
  };
}

function crossfadeScoreSurface(target, surface, collapsing) {
  const win = target.ownerDocument.defaultView;
  if (!target.animate || win.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const background = win.getComputedStyle(target).backgroundColor;
  if (background === surface.background) return;
  const ghost = surface.content;
  ghost.classList.add('score-surface-ghost');
  for (const node of [ghost, ...ghost.querySelectorAll('*')])
    for (const attr of [...node.attributes])
      if (attr.name === 'id' || attr.name === 'name' || attr.name.startsWith('data-'))
        node.removeAttribute(attr.name);
  ghost.hidden = false;
  ghost.inert = true;
  ghost.setAttribute('aria-hidden', 'true');
  Object.assign(ghost.style, {
    position: 'absolute',
    inset: '0',
    width: '100%',
    height: '100%',
    minHeight: '0',
    margin: '0',
    border: '0',
    background: 'transparent',
    pointerEvents: 'none',
    overflow: 'clip',
  });
  const position = target.style.position;
  target.style.position = 'relative';
  let copy;
  if (target.matches('button')) {
    copy = target.ownerDocument.createElement('span');
    copy.append(...target.childNodes);
    target.append(copy);
  }
  const children = [...target.children];
  target.append(ghost);
  const options = {
    duration: ROW_MOTION_MS,
    easing: collapsing ? ROW_COLLAPSE_EASING : ROW_EXPAND_EASING,
  };
  target.animate(
    [{ backgroundColor: surface.background }, { backgroundColor: background }],
    options,
  );
  for (const child of children) child.animate([{ opacity: 0 }, { opacity: 1 }], options);
  const fade = ghost.animate([{ opacity: 1 }, { opacity: 0 }], options);
  const cleanup = () => {
    ghost.remove();
    copy?.replaceWith(...copy.childNodes);
    target.style.position = position;
  };
  fade.finished.then(cleanup, cleanup);
}

export function expandInitialScoreEditor(root) {
  const editor = root.querySelector('#my-score-editor:not([hidden])');
  if (!editor) return;
  revealScoreEditor(editor, { duration: ROW_MOTION_MS });
  return morphScoreRow(editor, 0);
}

export async function removeScoreRow(row) {
  if (!row?.isConnected) return;
  const win = row.ownerDocument.defaultView;
  if (row.animate && !win.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const gap = parseFloat(win.getComputedStyle(row.parentElement).rowGap) || 0;
    const animation = row.animate(
      [
        { height: `${row.getBoundingClientRect().height}px`, opacity: 1 },
        {
          height: '0px',
          minHeight: '0px',
          paddingTop: '0px',
          paddingBottom: '0px',
          borderTopWidth: '0px',
          borderBottomWidth: '0px',
          marginBottom: `${-gap}px`,
          opacity: 0,
        },
      ],
      { duration: 280, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' },
    );
    row.style.overflow = 'clip';
    row.style.pointerEvents = 'none';
    try {
      await animation.finished;
    } catch {
      /* A page change can interrupt removal. */
    }
  }
  row.remove();
}

function cancelScroll(win) {
  scrollJobs.get(win)?.cancel?.();
  scrollJobs.delete(win);
}

export function prepareScoreEditorCollapse(form) {
  const editor = form.closest('#my-score-editor');
  const origin = editor && origins.get(editor);
  if (!origin) return;
  const doc = editor.ownerDocument,
    win = doc.defaultView;
  cancelScroll(win);
  if (
    !win.scrollY ||
    win.matchMedia('(prefers-reduced-motion: reduce)').matches ||
    !win.requestAnimationFrame
  )
    return;
  // Measure the restored row outside document flow so measuring never shrinks
  // the page or clamps the current scroll position.
  const probe = origin.row.cloneNode(true);
  probe.hidden = false;
  Object.assign(probe.style, {
    position: 'absolute',
    visibility: 'hidden',
    width: `${editor.getBoundingClientRect().width}px`,
  });
  editor.after(probe);
  const margins = (element) => {
    const style = win.getComputedStyle(element);
    return (parseFloat(style.marginTop) || 0) + (parseFloat(style.marginBottom) || 0);
  };
  const removed =
    editor.getBoundingClientRect().height +
    margins(editor) -
    probe.getBoundingClientRect().height -
    margins(probe);
  probe.remove();
  const scrolling = doc.scrollingElement || doc.documentElement;
  const target = Math.max(0, scrolling.scrollHeight - removed - win.innerHeight);
  if (win.scrollY <= target + 1) return;
  const root = doc.documentElement;
  const minimum = root.style.minHeight;
  root.style.minHeight = `${scrolling.scrollHeight}px`;
  const release = () => {
    root.style.minHeight = minimum;
  };
  const job = { cancel: release };
  scrollJobs.set(win, job);
  const start = win.scrollY;
  let began;
  return new Promise((resolve) => {
    const step = (now) => {
      if (scrollJobs.get(win) !== job) {
        resolve(false);
        return;
      }
      began ??= now;
      const progress = Math.min(1, (now - began) / ROW_MOTION_MS);
      const eased = progress * progress * (3 - 2 * progress);
      win.scrollTo({ top: start + (target - start) * eased, behavior: 'instant' });
      if (progress < 1) win.requestAnimationFrame(step);
      else {
        scrollJobs.delete(win);
        release();
        resolve(true);
      }
    };
    win.requestAnimationFrame(step);
  });
}

function scoreEditorScrollDelta(editor) {
  const win = editor.ownerDocument.defaultView;
  const viewport = win.visualViewport;
  const height = viewport?.height || win.innerHeight;
  const margin = height * 0.04;
  const top = (viewport?.offsetTop || 0) + margin;
  let bottom = (viewport?.offsetTop || 0) + height - margin;
  for (const bar of editor.ownerDocument.querySelectorAll('.tabs, [data-page-subtabs]')) {
    if (win.getComputedStyle(bar).position !== 'fixed') continue;
    const rect = bar.getBoundingClientRect();
    if (rect.height && rect.top > top) bottom = Math.min(bottom, rect.top - margin);
  }
  const rect = editor.getBoundingClientRect();
  return Math.max(0, rect.height > bottom - top ? rect.top - top : rect.bottom - bottom);
}

export function revealScoreEditor(editor, { duration = 0 } = {}) {
  const win = editor.ownerDocument.defaultView;
  const delta = scoreEditorScrollDelta(editor);
  if (!Number.isFinite(delta) || Math.abs(delta) <= 1) return;
  const reduced = win.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (duration && !reduced) {
    const job = {};
    scrollJobs.set(win, job);
    const start = win.scrollY;
    const started = win.performance.now();
    const step = (now) => {
      if (scrollJobs.get(win) !== job || editor.hidden || !editor.isConnected) return;
      const progress = Math.min(1, (now - started) / duration);
      const eased = 1 - (1 - progress) ** 3;
      win.scrollTo({ top: start + delta * eased, behavior: 'instant' });
      if (progress < 1) win.requestAnimationFrame(step);
      else scrollJobs.delete(win);
    };
    win.requestAnimationFrame(step);
  } else
    win.scrollBy({
      top: delta,
      behavior: reduced ? 'instant' : 'smooth',
    });
}

function morphScoreRow(element, fromHeight, options = {}) {
  running.get(element)?.cancel();
  const win = element.ownerDocument.defaultView;
  if (!element.animate || win.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const height = element.getBoundingClientRect().height;
  const from = { height: `${fromHeight}px` },
    to = { height: `${height}px` };
  if (options.margins) {
    const style = win.getComputedStyle(element);
    Object.assign(from, { marginTop: options.margins.top, marginBottom: options.margins.bottom });
    Object.assign(to, { marginTop: style.marginTop, marginBottom: style.marginBottom });
  }
  const animation = element.animate([from, to], {
    duration: ROW_MOTION_MS,
    easing: options.easing || (fromHeight > height ? ROW_COLLAPSE_EASING : ROW_EXPAND_EASING),
  });
  if (options.startTime != null) animation.startTime = options.startTime;
  element.style.overflow = 'clip';
  element.style.boxSizing = 'border-box';
  running.set(element, animation);
  const finish = () => {
    if (running.get(element) !== animation) return;
    element.style.overflow = '';
    element.style.boxSizing = '';
    running.delete(element);
  };
  animation.finished.then(finish, finish);
  return animation.finished.catch(() => {});
}

export function closeScoreEditor(editor, { focus = true, scroll = true, animate = true } = {}) {
  const origin = origins.get(editor);
  if (!origin) return;
  if (scroll) prepareScoreEditorCollapse(editor.querySelector('form'));
  const height = editor.getBoundingClientRect().height;
  const surface = origin.row.matches('button') ? scoreSurface(editor) : null;
  editor.hidden = true;
  editor.innerHTML = '';
  origin.row.hidden = false;
  origin.home.before(editor);
  origin.home.remove();
  origins.delete(editor);
  if (animate) {
    morphScoreRow(origin.row, height);
    if (!surface) fadeResultValue(origin.row);
    if (surface) crossfadeScoreSurface(origin.row, surface, true);
  }
  if (focus)
    (origin.row.matches('button')
      ? origin.row
      : origin.row.querySelector('[data-action="range-edit"]')
    )?.focus({ preventScroll: true });
}

function motionBox(element) {
  const style = element.ownerDocument.defaultView.getComputedStyle(element);
  return {
    height: element.getBoundingClientRect().height,
    margins: { top: style.marginTop, bottom: style.marginBottom },
  };
}

function stopScoreMotion(element) {
  running.get(element)?.cancel();
  running.delete(element);
  for (const animation of element.getAnimations?.() || []) animation.cancel();
  element.style.overflow = '';
  element.style.boxSizing = '';
}

function holdScorePage(doc) {
  const root = doc.documentElement,
    body = doc.body;
  const minimum = root.style.minHeight,
    anchoring = body.style.overflowAnchor;
  root.style.minHeight = `${(doc.scrollingElement || root).scrollHeight}px`;
  body.style.overflowAnchor = 'none';
  let released = false;
  return () => {
    if (released) return;
    released = true;
    root.style.minHeight = minimum;
    body.style.overflowAnchor = anchoring;
  };
}

function animateScoreSwitch(editor, motions, release) {
  const doc = editor.ownerDocument,
    win = doc.defaultView;
  const reduced = win.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const start = win.scrollY;
  const naturalBottom = doc.body.getBoundingClientRect().bottom + start;
  const max = Number.isFinite(naturalBottom)
    ? Math.max(0, naturalBottom - win.innerHeight)
    : Infinity;
  const delta = scoreEditorScrollDelta(editor);
  const target = Number.isFinite(delta) ? Math.min(max, start + delta) : start;
  const began = doc.timeline?.currentTime ?? win.performance.now();
  const easing = ROW_COLLAPSE_EASING;
  const animations = motions.map(({ element, from }) =>
    morphScoreRow(element, from.height, { margins: from.margins, easing, startTime: began }),
  );
  if (reduced || !win.requestAnimationFrame) {
    release();
    return;
  }
  let resolveScroll;
  const scrolling = new Promise((resolve) => {
    resolveScroll = resolve;
  });
  const job = {
    cancel: () => {
      release();
      resolveScroll();
    },
  };
  scrollJobs.set(win, job);
  const step = (now) => {
    if (scrollJobs.get(win) !== job) return;
    if (!editor.isConnected) {
      scrollJobs.delete(win);
      job.cancel();
      return;
    }
    const progress = Math.min(1, Math.max(0, (now - began) / ROW_MOTION_MS));
    const eased = progress * progress * (3 - 2 * progress);
    if (Number.isFinite(start) && Math.abs(target - start) > 1)
      win.scrollTo({ top: start + (target - start) * eased, behavior: 'instant' });
    if (progress < 1) win.requestAnimationFrame(step);
    else resolveScroll();
  };
  win.requestAnimationFrame(step);
  Promise.all([...animations, scrolling]).then(() => {
    if (scrollJobs.get(win) !== job) return;
    scrollJobs.delete(win);
    release();
  });
}

export function openScoreEditor(editor, trigger, content) {
  const doc = editor.ownerDocument,
    win = doc.defaultView;
  cancelScroll(win);
  const previous = origins.get(editor);
  const row = trigger.closest('[data-result-row]') || trigger;
  const incoming = motionBox(row);
  const outgoing = previous && {
    element: previous.row,
    from: motionBox(editor),
    surface: previous.row.matches('button') ? scoreSurface(editor) : null,
  };
  const release = previous ? holdScorePage(doc) : null;
  const motions = [];
  if (previous) {
    // A rapid third click retargets every still-moving row from its current size.
    for (const element of editor
      .closest('.my-session-results')
      .querySelectorAll('.range-ledger-entry, .range-add')) {
      if (element !== row && element !== previous.row && running.has(element)) {
        motions.push({ element, from: motionBox(element) });
        stopScoreMotion(element);
      }
    }
    stopScoreMotion(editor);
    stopScoreMotion(row);
  }
  closeScoreEditor(editor, { focus: false, scroll: false, animate: !previous });
  const resultValue = captureResultValue(row);
  const surface = row.matches('button') ? scoreSurface(row) : null;
  const home = doc.createComment('score editor home');
  editor.before(home);
  row.before(editor);
  origins.set(editor, { row, home });
  editor.dataset.editingRecord = String(row.hasAttribute('data-result-row'));
  row.hidden = true;
  editor.innerHTML = content;
  editor.hidden = false;
  if (previous) {
    motions.push(outgoing, { element: editor, from: incoming });
    animateScoreSwitch(editor, motions, release);
    if (outgoing.surface) crossfadeScoreSurface(outgoing.element, outgoing.surface, true);
    else fadeResultValue(outgoing.element);
  } else {
    revealScoreEditor(editor, { duration: ROW_MOTION_MS });
    morphScoreRow(editor, incoming.height);
  }
  fadeEditingValue(editor, resultValue);
  if (surface) crossfadeScoreSurface(editor, surface, false);
}

export function captureScoreEditor(form) {
  const editor = form.closest('#my-score-editor');
  if (!editor) return null;
  return {
    height: editor.getBoundingClientRect().height,
    entry: form.dataset.entry,
    ids: new Set(
      [...editor.closest('.my-session-results').querySelectorAll('[data-result-row]')].map(
        (row) => row.dataset.resultRow,
      ),
    ),
  };
}

export async function finishScoreEditor(root, snapshot) {
  if (!snapshot) return;
  const rows = [...root.querySelectorAll('.my-session-results [data-result-row]')];
  const row = rows.find((row) =>
    snapshot.entry
      ? row.dataset.resultRow === snapshot.entry
      : !snapshot.ids.has(row.dataset.resultRow),
  );
  if (!row) return;
  const add = !snapshot.entry && row.closest('.my-session-results').querySelector('.range-add');
  if (add) add.hidden = true;
  if (snapshot.entry) fadeResultValue(row);
  await morphScoreRow(row, snapshot.height);
  if (!add?.isConnected) return;
  add.hidden = false;
  const win = add.ownerDocument.defaultView;
  if (!add.animate || win.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const slot = add.ownerDocument.createElement('div');
  slot.className = 'score-add-reveal';
  slot.style.display = 'flow-root';
  slot.style.overflow = 'clip';
  add.before(slot);
  slot.append(add);
  const height = slot.getBoundingClientRect().height;
  const animation = slot.animate(
    [
      { height: '0px', opacity: 0 },
      { height: `${height}px`, opacity: 1 },
    ],
    {
      duration: 280,
      easing: ROW_EXPAND_EASING,
    },
  );
  try {
    await animation.finished;
  } catch {
    /* Navigation can interrupt the reveal. */
  }
  slot.replaceWith(add);
}
