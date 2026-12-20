// A manual popover escapes dialog overflow and paints above the modal top layer.
export function createToast(
  element,
  { view = window, activeDialog = () => null, duration = 6500 } = {},
) {
  const doc = element.ownerDocument;
  const supportsPopover = typeof element.showPopover === 'function';
  let visible = false;
  let timer;
  let fallbackHost = null;
  if (supportsPopover) element.setAttribute('popover', 'manual');

  function viewport() {
    const screen = view.visualViewport;
    element.style.setProperty(
      '--toast-center',
      `${(screen?.offsetLeft || 0) + (screen?.width || view.innerWidth) / 2}px`,
    );
    element.style.setProperty('--toast-width', `${screen?.width || view.innerWidth}px`);
    element.style.setProperty('--toast-height', `${screen?.height || view.innerHeight}px`);
    element.style.setProperty(
      '--toast-bottom-inset',
      `${Math.max(0, view.innerHeight - (screen?.height || view.innerHeight) - (screen?.offsetTop || 0))}px`,
    );
  }
  function hidePopover() {
    if (supportsPopover && element.matches(':popover-open')) element.hidePopover();
  }
  function sync() {
    const dialog = activeDialog();
    const parent = dialog?.open ? dialog : doc.body;
    // Re-show after opening or switching dialogs to remain the newest top-layer entry.
    hidePopover();
    if (element.parentNode !== parent) parent.append(element);
    fallbackHost?.classList.remove('toast-fallback-host');
    fallbackHost = !supportsPopover && parent !== doc.body && visible ? parent : null;
    fallbackHost?.classList.add('toast-fallback-host');
    viewport();
    if (visible && supportsPopover) element.showPopover();
  }
  function hide() {
    visible = false;
    view.clearTimeout(timer);
    hidePopover();
    element.classList.remove('is-visible');
    fallbackHost?.classList.remove('toast-fallback-host');
    fallbackHost = null;
  }
  view.visualViewport?.addEventListener('resize', viewport);
  view.visualViewport?.addEventListener('scroll', viewport);
  view.addEventListener('resize', viewport);
  return {
    sync,
    hide,
    show(message) {
      element.textContent = message;
      visible = true;
      element.classList.add('is-visible');
      sync();
      view.clearTimeout(timer);
      timer = view.setTimeout(hide, duration);
    },
  };
}
