export function growResultNote(input) {
  if (!input.clientWidth) return;
  const parent = input.parentElement;
  const minimum = parent.style.minHeight;
  // Hold the surrounding layout while measuring, avoiding transient scroll jumps.
  parent.style.minHeight = `${parent.getBoundingClientRect().height}px`;
  const style = input.ownerDocument.defaultView.getComputedStyle(input);
  const border =
    (parseFloat(style.borderTopWidth) || 0) + (parseFloat(style.borderBottomWidth) || 0);
  input.style.height = 'auto';
  input.style.height = `${Math.ceil(input.scrollHeight + border)}px`;
  parent.style.minHeight = minimum;
}

export function enableAutoGrowResultNotes(root = document) {
  const doc = root.nodeType === 9 ? root : root.ownerDocument,
    win = doc.defaultView;
  const tracked = new Map();
  const resize = new win.ResizeObserver((entries) => {
    for (const { target } of entries) {
      const width = target.clientWidth;
      if (tracked.get(target) !== width) {
        tracked.set(target, width);
        growResultNote(target);
      }
    }
  });
  const refresh = () => {
    for (const input of tracked.keys())
      if (!input.isConnected) {
        resize.unobserve(input);
        tracked.delete(input);
      }
    for (const input of root.querySelectorAll('[data-autogrow-note]'))
      if (!tracked.has(input)) {
        tracked.set(input, input.clientWidth);
        resize.observe(input);
        growResultNote(input);
      }
  };
  const input = (event) => {
    if (event.target.matches?.('[data-autogrow-note]')) growResultNote(event.target);
  };
  const observer = new win.MutationObserver(refresh);
  observer.observe(root, { childList: true, subtree: true });
  root.addEventListener('input', input);
  refresh();
  return () => {
    observer.disconnect();
    resize.disconnect();
    tracked.clear();
    root.removeEventListener('input', input);
  };
}
