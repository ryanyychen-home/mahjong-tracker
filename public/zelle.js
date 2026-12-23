import { escapeHtml as esc } from './ui.js';
export function zelleCopyValue(value) {
  const text = String(value ?? '').trim();
  if (!/^\+?[\d\s().-]+$/.test(text)) return text;
  const digits = text.replace(/\D/g, '');
  if (digits.length === 10) return digits;
  if (digits.length === 11 && digits.startsWith('1')) return digits.slice(1);
  return text;
}

export function formatZelle(value) {
  const raw = zelleCopyValue(value);
  if (/^\d{10}$/.test(raw)) return `(${raw.slice(0, 3)}) ${raw.slice(3, 6)}-${raw.slice(6)}`;
  return raw;
}

export function zelleMarkup(value, empty = '尚未填寫') {
  const raw = zelleCopyValue(value);
  if (!raw) return esc(empty);
  return `<span class="zelle-contact"><button type="button" class="zelle-value" data-copy-zelle="${esc(raw)}" title="複製 Zelle">${esc(formatZelle(value))}</button><button type="button" class="zelle-copy" data-copy-zelle="${esc(raw)}" aria-label="複製 Zelle ${/^\d{10}$/.test(raw) ? '電話號碼' : '資料'}" title="複製 Zelle"><svg class="zelle-copy-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="9" y="9" width="11" height="12" rx="2"/><path stroke-linecap="round" stroke-linejoin="round" d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/></svg><svg class="zelle-check-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 4 4 10-10"/></svg></button></span>`;
}

const copyFeedback = new WeakMap();
export function confirmZelleCopy(control) {
  const button = control.closest('.zelle-contact')?.querySelector('.zelle-copy');
  if (!button) return;
  const feedback = copyFeedback.get(button) || {
    label: button.getAttribute('aria-label'),
    title: button.title,
  };
  clearTimeout(feedback.timer);
  button.classList.add('is-copied');
  button.setAttribute('aria-label', '已複製 Zelle');
  button.setAttribute('aria-disabled', 'true');
  feedback.animation?.cancel();
  button.title = '已複製';
  if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    feedback.animation = button
      .querySelector('.zelle-check-icon')
      ?.animate?.(
        [
          { transform: 'scale(0.65)' },
          { transform: 'scale(1.25)', offset: 0.55 },
          { transform: 'scale(1)' },
        ],
        { duration: 260, easing: 'ease-out' },
      );
  }
  feedback.timer = setTimeout(() => {
    button.classList.remove('is-copied');
    button.removeAttribute('aria-disabled');
    button.setAttribute('aria-label', feedback.label);
    button.title = feedback.title;
    copyFeedback.delete(button);
  }, 1400);
  copyFeedback.set(button, feedback);
}
