// Keep a held press separate from the normal click, including retargeted touch clicks.
export function enableLongPress(element, activate, delay = 650) {
  const doc = element.ownerDocument;
  let press = null,
    timer = null,
    suppressClick = false;
  const cancel = () => {
    clearTimeout(timer);
    timer = null;
    press = null;
  };
  doc.addEventListener(
    'pointerdown',
    () => {
      suppressClick = false;
      cancel();
    },
    true,
  );
  element.addEventListener('pointerdown', (event) => {
    cancel();
    if (event.button !== 0 || !event.isPrimary) return;
    press = { id: event.pointerId, x: event.clientX, y: event.clientY };
    timer = setTimeout(() => {
      timer = null;
      suppressClick = true;
      activate();
    }, delay);
  });
  doc.addEventListener(
    'pointermove',
    (event) => {
      if (
        press?.id === event.pointerId &&
        Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10
      )
        cancel();
    },
    true,
  );
  for (const type of ['pointerup', 'pointercancel']) {
    doc.addEventListener(
      type,
      (event) => {
        if (press?.id === event.pointerId) cancel();
      },
      true,
    );
  }
  doc.addEventListener(
    'click',
    (event) => {
      if (!suppressClick || event.detail === 0) return;
      suppressClick = false;
      event.preventDefault();
      event.stopImmediatePropagation();
    },
    true,
  );
  element.addEventListener('contextmenu', (event) => event.preventDefault());
  element.addEventListener('pointerleave', cancel);
  doc.defaultView?.addEventListener('blur', cancel);
  doc.addEventListener('visibilitychange', () => {
    if (doc.hidden) cancel();
  });
}

export function enableLayerEscape(dialog, dismiss) {
  dialog.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    // Prevent the browser's native close request from racing a restored layer.
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) dismiss();
  });
}

// Listen on the document: mobile browsers can retarget backdrop touches.
// Close on gesture end rather than relying on a synthetic mouse click.
export function enableLightDismiss(dialog, dismiss = () => dialog.close()) {
  const doc = dialog.ownerDocument;
  let gesture = null,
    allowClick = null,
    suppressClick = false;
  const outside = (point) => {
    const rect = dialog.getBoundingClientRect();
    return (
      point.clientX < rect.left ||
      point.clientX > rect.right ||
      point.clientY < rect.top ||
      point.clientY > rect.bottom
    );
  };
  const begin = (point, type, id) => {
    suppressClick = false;
    allowClick = null;
    gesture = dialog.open ? { type, id, outside: outside(point) } : null;
  };
  const end = (event, point, type, id) => {
    if (!gesture || gesture.type !== type || gesture.id !== id) return;
    const shouldDismiss = dialog.open && gesture.outside && outside(point);
    allowClick = gesture.outside;
    gesture = null;
    if (shouldDismiss) {
      dismiss();
      suppressClick = true;
      if (event.cancelable) event.preventDefault();
    }
  };
  doc.addEventListener('pointerdown', (e) => begin(e, 'pointer', e.pointerId), true);
  doc.addEventListener('pointerup', (e) => end(e, e, 'pointer', e.pointerId), true);
  doc.addEventListener(
    'pointercancel',
    () => {
      gesture = null;
      allowClick = false;
    },
    true,
  );
  doc.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length !== 1) {
        gesture = null;
        allowClick = false;
        return;
      }
      const p = e.touches[0];
      begin(p, 'touch', p.identifier);
    },
    { capture: true, passive: true },
  );
  doc.addEventListener(
    'touchend',
    (e) => {
      for (const p of e.changedTouches) end(e, p, 'touch', p.identifier);
    },
    { capture: true, passive: false },
  );
  doc.addEventListener(
    'touchcancel',
    () => {
      gesture = null;
      allowClick = false;
    },
    true,
  );
  doc.addEventListener(
    'click',
    (e) => {
      if (suppressClick) {
        suppressClick = false;
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }
      if (dialog.open && e.detail !== 0 && allowClick !== false && outside(e)) dismiss();
      allowClick = null;
    },
    true,
  );
  dialog.addEventListener('close', () => {
    gesture = null;
    allowClick = null;
  });
}
