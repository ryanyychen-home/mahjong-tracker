export function syncScoreSign(form) {
  const field = form?.querySelector('[data-score-sign-field]');
  if (!field) return;
  const input = form.elements.magnitude,
    outcome = form.elements.outcome;
  const loss = outcome.value === 'loss';
  field.dataset.outcome = loss ? 'loss' : 'win';
  field.dataset.zero = String(/^0+$/.test(input.value));
  const toggle = field.querySelector('[data-score-sign]');
  const text = loss ? '−' : '＋';
  if (toggle.textContent !== text) toggle.textContent = text;
  toggle.setAttribute('aria-pressed', String(loss));
  toggle.setAttribute('aria-label', loss ? '改為正分' : '改為負分');
}

export function enableScoreSignControls(root = document) {
  const doc = root.nodeType === 9 ? root : root.ownerDocument;
  const previous = new WeakMap();
  const numericInput = (target) =>
    target.matches?.('[name="magnitude"]') && target.closest('[data-score-sign-field]');
  const valid = (value) => /^\d{0,9}$/.test(value);
  const canonical = (value) => value.replace(/^0+(?=\d)/, '');
  const normalize = (input) => {
    const value = canonical(input.value);
    if (!valid(value)) return false;
    if (value !== input.value) {
      const removed = input.value.length - value.length;
      const start = input.selectionStart,
        end = input.selectionEnd;
      input.value = value;
      if (start != null)
        input.setSelectionRange(Math.max(0, start - removed), Math.max(0, end - removed));
    }
    return true;
  };
  const remember = (input) => {
    if (valid(input.value))
      previous.set(input, {
        value: input.value,
        start: input.selectionStart,
        end: input.selectionEnd,
      });
  };
  const focus = (event) => {
    if (numericInput(event.target)) {
      normalize(event.target);
      remember(event.target);
    }
  };
  const beforeinput = (event) => {
    const input = event.target;
    if (!numericInput(input)) return;
    remember(input);
    if (!event.inputType?.startsWith('insert') || event.data == null) return;
    const start = input.selectionStart ?? input.value.length,
      end = input.selectionEnd ?? start;
    const proposed = input.value.slice(0, start) + event.data + input.value.slice(end);
    if (!/^\d*$/.test(event.data) || !valid(canonical(proposed))) {
      event.preventDefault();
      return;
    }
    // Normalize before native maxlength truncates a long zero-prefixed insertion.
    if (proposed.length > 9) {
      event.preventDefault();
      input.value = canonical(proposed);
      const caret = Math.max(0, start + event.data.length - (proposed.length - input.value.length));
      input.setSelectionRange(caret, caret);
      input.dispatchEvent(new doc.defaultView.Event('input', { bubbles: true }));
    }
  };
  const keydown = (event) => {
    if (
      numericInput(event.target) &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey &&
      !event.isComposing &&
      event.key.length === 1 &&
      !/^\d$/.test(event.key)
    )
      event.preventDefault();
  };
  const paste = (event) => {
    const input = event.target;
    if (!numericInput(input) || !event.clipboardData) return;
    const text = event.clipboardData.getData('text').trim();
    const start = input.selectionStart ?? input.value.length,
      end = input.selectionEnd ?? start;
    event.preventDefault();
    if (
      !/^\d+$/.test(text) ||
      !valid(canonical(input.value.slice(0, start) + text + input.value.slice(end)))
    )
      return;
    input.setRangeText(text, start, end, 'end');
    input.dispatchEvent(new doc.defaultView.Event('input', { bubbles: true }));
  };
  const pointerdown = (event) => {
    const button = event.target.closest?.('[data-score-sign]');
    if (button && event.button === 0 && doc.activeElement === button.form.elements.magnitude)
      event.preventDefault();
  };
  const click = (event) => {
    const button = event.target.closest?.('[data-score-sign]');
    if (!button || button.disabled) return;
    const form = button.form,
      input = form.elements.magnitude;
    form.elements.outcome.value = form.elements.outcome.value === 'loss' ? 'win' : 'loss';
    form.dataset.dirty = 'true';
    syncScoreSign(form);
    input.focus({ preventScroll: true });
    form.elements.outcome.dispatchEvent(new doc.defaultView.Event('change', { bubbles: true }));
  };
  const update = (event) => {
    const input = event.target;
    if (numericInput(input)) {
      if (!normalize(input)) {
        const old = previous.get(input) ?? {
          value: valid(input.defaultValue) ? input.defaultValue : '',
          start: null,
          end: null,
        };
        input.value = old.value;
        if (old.start != null) input.setSelectionRange(old.start, old.end);
      }
      remember(input);
    }
    if (event.target.matches?.('[name="magnitude"],[name="outcome"]'))
      syncScoreSign(event.target.closest('form'));
  };
  root.addEventListener('pointerdown', pointerdown, { passive: false });
  root.addEventListener('focusin', focus);
  root.addEventListener('beforeinput', beforeinput, { passive: false });
  root.addEventListener('keydown', keydown);
  root.addEventListener('paste', paste, { passive: false });
  root.addEventListener('click', click);
  root.addEventListener('input', update);
  root.addEventListener('change', update);
  return () => {
    root.removeEventListener('pointerdown', pointerdown);
    root.removeEventListener('focusin', focus);
    root.removeEventListener('beforeinput', beforeinput);
    root.removeEventListener('keydown', keydown);
    root.removeEventListener('paste', paste);
    root.removeEventListener('click', click);
    root.removeEventListener('input', update);
    root.removeEventListener('change', update);
  };
}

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
