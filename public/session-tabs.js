// Toggle existing panels instead of rendering again, preserving unfinished scores.
export function selectSessionView(root, view, focus = false) {
  if (!['mine', 'overview', 'games'].includes(view)) return false;
  const tabs = [...root.querySelectorAll('[data-session-view]')];
  if (!tabs.length) return false;
  for (const tab of tabs) {
    const selected = tab.dataset.sessionView === view;
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
    if (selected && focus) tab.focus();
  }
  for (const panel of root.querySelectorAll('[data-session-panel]'))
    panel.hidden = panel.dataset.sessionPanel !== view;
  return true;
}
