let observer;

export function enableNotePreviews(root) {
  observer?.disconnect();
  const previews = [...root.querySelectorAll('[data-note-preview]')];
  const update = (preview) => {
    if (!preview.isConnected || preview.dataset.expanded === 'true') return;
    const text = preview.querySelector('.note-preview-text');
    const button = preview.querySelector('[data-note-toggle]');
    button.hidden = text.scrollWidth <= preview.clientWidth && !/[\r\n]/.test(text.textContent);
  };
  for (const preview of previews) {
    const button = preview.querySelector('[data-note-toggle]');
    button.onclick = () => {
      const expanded = preview.dataset.expanded !== 'true';
      preview.dataset.expanded = String(expanded);
      button.setAttribute('aria-expanded', String(expanded));
      button.setAttribute('aria-label', expanded ? '收合心得' : '展開心得');
      if (!expanded) update(preview);
    };
    update(preview);
  }
  if (typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(() => previews.forEach(update));
    previews.forEach((preview) => observer.observe(preview));
  }
  document.fonts?.ready.then(() => previews.forEach(update));
}
