const esc = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );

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
  return `<span class="zelle-contact"><span>${esc(formatZelle(value))}</span><button type="button" class="zelle-copy" data-copy-zelle="${esc(raw)}" aria-label="複製 Zelle ${/^\d{10}$/.test(raw) ? '電話號碼' : '資料'}" title="複製 Zelle"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="9" y="9" width="11" height="12" rx="2"/><path stroke-linecap="round" stroke-linejoin="round" d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/></svg></button></span>`;
}
