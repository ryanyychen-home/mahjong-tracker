export const escapeHtml = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (character) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character],
  );

export const pencilIcon =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="m16 3 5 5M3 21l5-1L21 7a2 2 0 0 0-5-5L3 15v6Z"/></svg>';

export function setFieldWarning(input, feedback, message) {
  input.setAttribute('aria-invalid', String(Boolean(message)));
  feedback.textContent = message;
  feedback.hidden = !message;
}

export function fieldValidationMessage(input) {
  const validity = input.validity;
  if (validity.valid || input.disabled) return '';
  if (validity.customError) return input.validationMessage;
  if (validity.valueMissing) return '請填寫此欄位。';
  if (validity.badInput || validity.typeMismatch) return '請輸入有效數字。';
  if (validity.rangeUnderflow) return `請輸入大於或等於 ${input.min} 的數字。`;
  if (validity.rangeOverflow) return `請輸入小於或等於 ${input.max} 的數字。`;
  if (validity.stepMismatch) return '請輸入整數。';
  if (validity.tooLong) return `最多可輸入 ${input.maxLength} 字。`;
  return input.validationMessage;
}
