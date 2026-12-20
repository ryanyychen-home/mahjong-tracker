// One dialog, multiple screens. Capturing the actual parent nodes preserves drafts
// and event handlers, rather than reconstructing a form when navigating back.
export function createPopupLayers({ capture, restore, display, hide }) {
  const parents = [];
  let active = false;
  const close = () => {
    parents.length = 0;
    active = false;
    hide();
  };
  const back = () => {
    if (parents.length) restore(parents.pop());
    else close();
  };
  return {
    show(content, { replace = false } = {}) {
      if (active && !replace) parents.push(capture());
      active = true;
      display(content);
    },
    back,
    close,
    nativeClosed() {
      if (active) back();
    },
    get depth() {
      return active ? parents.length + 1 : 0;
    },
  };
}
