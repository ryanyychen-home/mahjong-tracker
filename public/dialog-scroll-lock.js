// Fixed-body locking also prevents background touch scrolling in iPhone Safari.
export function enableDialogScrollLock(doc = document) {
  const win = doc.defaultView;
  const body = doc.body,
    root = doc.documentElement;
  let saved;
  const restore = () => {
    if (!saved) return;
    const previous = saved;
    saved = null;
    Object.assign(body.style, previous.body);
    root.style.overflow = previous.rootOverflow;
    const behavior = root.style.scrollBehavior;
    root.style.scrollBehavior = 'auto';
    win.scrollTo(previous.x, previous.y);
    root.style.scrollBehavior = behavior;
  };
  const sync = () => {
    if (doc.querySelector('dialog[open]')) {
      if (saved) return;
      saved = {
        x: win.scrollX,
        y: win.scrollY,
        rootOverflow: root.style.overflow,
        body: Object.fromEntries(
          ['position', 'top', 'left', 'width', 'overflow'].map((key) => [key, body.style[key]]),
        ),
      };
      root.style.overflow = 'hidden';
      Object.assign(body.style, {
        position: 'fixed',
        top: `${-saved.y}px`,
        left: `${-saved.x}px`,
        width: '100%',
        overflow: 'hidden',
      });
    } else restore();
  };
  const observer = new win.MutationObserver(sync);
  observer.observe(body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['open'],
  });
  sync();
  return () => {
    observer.disconnect();
    restore();
  };
}
