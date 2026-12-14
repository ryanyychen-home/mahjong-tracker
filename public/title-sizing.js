export function fitPlayerTitle(tag, readStyle = getComputedStyle) {
  const text = tag.querySelector('.player-title-text');
  if (!text || !tag.clientWidth) return;
  text.style.fontSize = '';
  const style = readStyle(tag);
  const available =
    tag.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  const natural = text.getBoundingClientRect().width;
  if (available > 0 && natural > available) {
    const size = Math.floor(((parseFloat(style.fontSize) * available) / natural) * 10) / 10;
    text.style.fontSize = `${size}px`;
  }
}

export function enablePlayerTitleSizing(root = document) {
  let frame;
  const schedule = () => {
    if (frame !== undefined) return;
    frame = requestAnimationFrame(() => {
      frame = undefined;
      root.querySelectorAll('.player-title').forEach((tag) => fitPlayerTitle(tag));
    });
  };
  const observer = new MutationObserver(schedule);
  observer.observe(root.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['hidden', 'open'],
  });
  window.addEventListener('resize', schedule);
  root.fonts?.ready.then(schedule);
  root.fonts?.addEventListener('loadingdone', schedule);
  schedule();
}
