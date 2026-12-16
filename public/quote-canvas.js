const MIN_ZOOM = 0.15;
const MAX_ZOOM = 2.5;
const clampZoom = (scale) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, scale));

// Pack from the center out rather than filling rectangular rows. Collision boxes
// may overlap by a few pixels so the paper edges feel layered without hiding text.
export function circularQuoteLayout(boxes) {
  const placed = [],
    cells = new Map(),
    cellSize = 160,
    overlap = 6;
  const keys = (box) => {
    const result = [];
    for (
      let x = Math.floor((box.x - box.width / 2) / cellSize);
      x <= Math.floor((box.x + box.width / 2) / cellSize);
      x++
    )
      for (
        let y = Math.floor((box.y - box.height / 2) / cellSize);
        y <= Math.floor((box.y + box.height / 2) / cellSize);
        y++
      )
        result.push(`${x},${y}`);
    return result;
  };
  const ordered = boxes
    .map((box, index) => ({ ...box, index }))
    .sort((a, b) => b.width * b.height - a.width * a.height);
  for (const box of ordered) {
    let candidate;
    for (let step = 0; step < Math.max(5000, boxes.length * 1200); step++) {
      const radius = 8 * Math.sqrt(step),
        angle = step * 2.399963229728653 + box.index * 0.8;
      const next = { ...box, x: radius * Math.cos(angle), y: radius * Math.sin(angle) };
      const neighbors = new Set(keys(next).flatMap((key) => cells.get(key) || []));
      if (
        [...neighbors].every(
          (other) =>
            Math.abs(next.x - other.x) >= (next.width + other.width) / 2 - overlap ||
            Math.abs(next.y - other.y) >= (next.height + other.height) / 2 - overlap,
        )
      ) {
        candidate = next;
        break;
      }
    }
    candidate ||= {
      ...box,
      x: 0,
      y: Math.max(0, ...placed.map((other) => other.y + other.height / 2)) + box.height / 2 + 12,
    };
    placed.push(candidate);
    for (const key of keys(candidate)) {
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(candidate);
    }
  }
  if (!placed.length) return { width: 80, height: 80, positions: [] };
  const left = Math.min(...placed.map((box) => box.x - box.width / 2)),
    top = Math.min(...placed.map((box) => box.y - box.height / 2));
  const right = Math.max(...placed.map((box) => box.x + box.width / 2)),
    bottom = Math.max(...placed.map((box) => box.y + box.height / 2));
  return {
    width: Math.ceil(right - left + 80),
    height: Math.ceil(bottom - top + 80),
    positions: placed
      .sort((a, b) => a.index - b.index)
      .map((box) => ({ x: box.x - left + 40, y: box.y - top + 40 })),
  };
}

export function constrainQuoteView(view, viewport, board) {
  const scale = clampZoom(view.scale);
  const axis = (offset, windowSize, boardSize) => {
    const size = boardSize * scale;
    return size <= windowSize
      ? (windowSize - size) / 2
      : Math.max(windowSize - size - 24, Math.min(24, offset));
  };
  return {
    scale,
    x: axis(view.x, viewport.width, board.width),
    y: axis(view.y, viewport.height, board.height),
  };
}

export function initialQuoteView(viewport, board) {
  const scale = viewport.width >= 640 ? 0.9 : 0.65;
  return constrainQuoteView(
    {
      scale,
      x: (viewport.width - board.width * scale) / 2,
      y: (viewport.height - board.height * scale) / 2,
    },
    viewport,
    board,
  );
}

export function zoomQuoteView(view, scale, anchor) {
  const nextScale = clampZoom(scale);
  return {
    scale: nextScale,
    x: anchor.x - ((anchor.x - view.x) * nextScale) / view.scale,
    y: anchor.y - ((anchor.y - view.y) * nextScale) / view.scale,
  };
}

export function enableQuoteCanvas(section) {
  const viewport = section?.querySelector('[data-quote-viewport]');
  if (!viewport) return () => {};
  const board = section.querySelector('[data-quote-board]');
  board.style.setProperty('--quote-board-width', `${board.dataset.quoteWidth}px`);
  const entries = [...(board.querySelectorAll?.('.player-note-entry') || [])];
  const layoutQuotes = () => {
    if (!entries.length) return;
    const measurements = entries.map((entry) => {
      const width = entry.offsetWidth,
        height = entry.offsetHeight;
      const radians = ((parseFloat(getComputedStyle(entry).rotate) || 0) * Math.PI) / 180;
      return {
        width,
        height,
        visualWidth: Math.abs(width * Math.cos(radians)) + Math.abs(height * Math.sin(radians)),
        visualHeight: Math.abs(width * Math.sin(radians)) + Math.abs(height * Math.cos(radians)),
      };
    });
    const layout = circularQuoteLayout(
      measurements.map((m) => ({ width: m.visualWidth, height: m.visualHeight })),
    );
    board.style.width = `${layout.width}px`;
    board.style.height = `${layout.height}px`;
    entries.forEach((entry, index) => {
      entry.classList.add('is-placed');
      entry.style.left = `${layout.positions[index].x - measurements[index].width / 2}px`;
      entry.style.top = `${layout.positions[index].y - measurements[index].height / 2}px`;
    });
  };
  layoutQuotes();
  const output = section.querySelector('[data-quote-zoom-label]');
  const minus = section.querySelector('[data-quote-zoom="out"]');
  const plus = section.querySelector('[data-quote-zoom="in"]');
  const controller = new AbortController();
  const options = { signal: controller.signal };
  let view,
    touched = false,
    mouse = null,
    touch = null,
    suppressClickUntil = 0;
  const sizes = () => ({
    viewport: { width: viewport.clientWidth, height: viewport.clientHeight },
    board: { width: board.offsetWidth, height: board.offsetHeight },
  });
  function paint(next, interacted = true) {
    const size = sizes();
    view = constrainQuoteView(next, size.viewport, size.board);
    touched ||= interacted;
    board.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.scale})`;
    output.textContent = `${Math.round(view.scale * 100)}%`;
    minus.disabled = view.scale <= MIN_ZOOM;
    plus.disabled = view.scale >= MAX_ZOOM;
  }
  const reset = () => {
    touched = false;
    const size = sizes();
    paint(initialQuoteView(size.viewport, size.board), false);
  };
  const local = (point) => {
    const rect = viewport.getBoundingClientRect();
    return { x: point.clientX - rect.left, y: point.clientY - rect.top };
  };
  const zoom = (factor, anchor = { x: viewport.clientWidth / 2, y: viewport.clientHeight / 2 }) =>
    paint(zoomQuoteView(view, view.scale * factor, anchor));
  section.querySelector('[data-quote-zoom="reset"]').addEventListener('click', reset, options);
  minus.addEventListener('click', () => zoom(1 / 1.25), options);
  plus.addEventListener('click', () => zoom(1.25), options);
  viewport.addEventListener(
    'wheel',
    (event) => {
      // Trackpad pinch is represented as Ctrl+wheel. Normal wheel scrolling keeps
      // scrolling the profile page; Shift+wheel pans horizontally inside the board.
      if (event.ctrlKey) {
        event.preventDefault();
        zoom(Math.exp(-event.deltaY * 0.01), local(event));
      } else if (event.shiftKey) {
        event.preventDefault();
        paint({ ...view, x: view.x - (event.deltaX || event.deltaY) });
      }
    },
    { ...options, passive: false },
  );
  viewport.addEventListener(
    'pointerdown',
    (event) => {
      if (event.pointerType === 'touch' || event.button !== 0 || event.target.closest('a')) return;
      mouse = { id: event.pointerId, start: local(event), view: { ...view }, moved: false };
    },
    options,
  );
  viewport.addEventListener(
    'pointermove',
    (event) => {
      if (!mouse || event.pointerId !== mouse.id) return;
      const point = local(event),
        dx = point.x - mouse.start.x,
        dy = point.y - mouse.start.y;
      if (!mouse.moved && Math.hypot(dx, dy) < 5) return;
      mouse.moved = true;
      viewport.setPointerCapture(event.pointerId);
      viewport.classList.add('is-panning');
      event.preventDefault();
      paint({ ...mouse.view, x: mouse.view.x + dx, y: mouse.view.y + dy });
    },
    options,
  );
  const endMouse = () => {
    if (mouse?.moved) suppressClickUntil = performance.now() + 350;
    mouse = null;
    viewport.classList.remove('is-panning');
  };
  viewport.addEventListener('pointerup', endMouse, options);
  viewport.addEventListener('pointercancel', endMouse, options);
  viewport.addEventListener('lostpointercapture', endMouse, options);
  // Touch events allow the first finger's normal page scroll. Only a gesture that
  // starts with two fingers is claimed by this window, keeping native page inertia.
  const pair = (touches) => {
    const a = local(touches[0]),
      b = local(touches[1]);
    return {
      center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
    };
  };
  const startTouch = (event) => {
    if (event.touches.length < 2) return;
    event.preventDefault();
    const { center, distance } = pair(event.touches);
    touch = {
      distance,
      scale: view.scale,
      anchor: { x: (center.x - view.x) / view.scale, y: (center.y - view.y) / view.scale },
    };
    suppressClickUntil = performance.now() + 350;
  };
  viewport.addEventListener('touchstart', startTouch, { ...options, passive: false });
  viewport.addEventListener(
    'touchmove',
    (event) => {
      if (!touch) return;
      event.preventDefault();
      suppressClickUntil = performance.now() + 350;
      if (event.touches.length < 2) return;
      const { center, distance } = pair(event.touches),
        scale = clampZoom((touch.scale * distance) / touch.distance);
      paint({ scale, x: center.x - touch.anchor.x * scale, y: center.y - touch.anchor.y * scale });
    },
    { ...options, passive: false },
  );
  viewport.addEventListener(
    'touchend',
    (event) => {
      if (!touch) return;
      event.preventDefault();
      if (event.touches.length >= 2) startTouch(event);
      else if (!event.touches.length) touch = null;
    },
    { ...options, passive: false },
  );
  viewport.addEventListener(
    'touchcancel',
    () => {
      touch = null;
    },
    options,
  );
  viewport.addEventListener(
    'click',
    (event) => {
      if (performance.now() < suppressClickUntil) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    },
    { ...options, capture: true },
  );
  viewport.addEventListener(
    'keydown',
    (event) => {
      if (event.target !== viewport) return;
      const moves = {
        ArrowLeft: [40, 0],
        ArrowRight: [-40, 0],
        ArrowUp: [0, 40],
        ArrowDown: [0, -40],
      };
      if (moves[event.key]) {
        event.preventDefault();
        const [x, y] = moves[event.key];
        paint({ ...view, x: view.x + x, y: view.y + y });
      } else if (['+', '=', '-', '0'].includes(event.key)) {
        event.preventDefault();
        if (event.key === '0') reset();
        else zoom(event.key === '-' ? 1 / 1.25 : 1.25);
      }
    },
    options,
  );
  const observer = new ResizeObserver(() => {
    layoutQuotes();
    if (!view || !touched) reset();
    else paint(view, false);
  });
  observer.observe(viewport);
  observer.observe(board);
  entries.forEach((entry) => observer.observe(entry));
  reset();
  return () => {
    controller.abort();
    observer.disconnect();
  };
}
