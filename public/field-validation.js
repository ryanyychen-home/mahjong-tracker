import { fieldValidationMessage, fieldWarningValueChanged, setFieldWarning } from './ui.js';
import { MIN_PAYMENT_MICROS } from './money.js';

let warningId = 0;
function existingFeedback(field) {
  const doc = field.ownerDocument;
  const described = (field.getAttribute('aria-describedby') || '').split(/\s+/);
  for (const id of described) {
    const element = doc.getElementById(id);
    if (element?.classList.contains('field-warning')) return element;
  }
  return Array.from(
    (field.form || field.parentElement).querySelectorAll('[data-field-warning]'),
  ).find((element) => element.dataset.fieldWarning === field.name);
}

export function showFieldWarning(field, message) {
  let feedback = existingFeedback(field);
  if (!feedback && !message) return;
  if (!feedback) {
    feedback = field.ownerDocument.createElement('p');
    feedback.id = `field-validation-${++warningId}`;
    feedback.className = 'field-warning';
    feedback.setAttribute('role', 'alert');
    if (field.name) feedback.dataset.fieldWarning = field.name;
    const anchor =
      field.closest('.payment-confirm-summary,.payment-select-field') ||
      (['checkbox', 'radio'].includes(field.type) ? field.closest('label') : null) ||
      field;
    anchor.after(feedback);
  }
  if (feedback.id) {
    const described = new Set(
      (field.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean),
    );
    described.add(feedback.id);
    field.setAttribute('aria-describedby', [...described].join(' '));
  }
  setFieldWarning(field, feedback, message);
}

export function enableFieldValidation(root) {
  const ownedErrors = new WeakMap();
  const updateRules = (form) => {
    if (!form) return;
    for (const field of Array.from(form.elements)) {
      if (!field.matches?.('[data-positive-amount],[data-different-from]') || field.disabled)
        continue;
      if (field.validity.customError && ownedErrors.get(field) !== field.validationMessage)
        continue;
      let message = '';
      if (
        field.hasAttribute('data-positive-amount') &&
        field.value &&
        /^0*(?:\.0*)?$/.test(field.value)
      )
        message = '金額必須大於零。';
      if (
        field.hasAttribute('data-payment-amount') &&
        /^(0|[1-9]\d{0,11})(\.\d{1,2})?$/.test(field.value) &&
        Number(field.value) < Number(MIN_PAYMENT_MICROS) / 1000000
      )
        message = '每筆付款至少需 $1.00。';
      if (field.dataset.differentFrom) {
        const other = field.ownerDocument.getElementById(field.dataset.differentFrom);
        if (field.value && other?.value === field.value) message = '付款人與收款人不可相同。';
      }
      field.setCustomValidity(message);
      if (message) ownedErrors.set(field, message);
      else ownedErrors.delete(field);
    }
  };
  const invalid = (event) => {
    const field = event.target;
    if (!field.matches?.('input,select,textarea')) return;
    event.preventDefault();
    showFieldWarning(field, fieldValidationMessage(field));
    const first = field.form
      ? Array.from(field.form.elements).find(
          (control) => control.willValidate && !control.validity.valid,
        )
      : field;
    if (field === first) field.focus();
  };
  const changed = (event) => {
    const field = event.target;
    if (!field.matches?.('input,select,textarea')) return;
    if (fieldWarningValueChanged(field)) showFieldWarning(field, '');
    updateRules(field.form);
    if (event.type === 'change' && !field.form && !field.validity.valid)
      showFieldWarning(field, fieldValidationMessage(field));
  };
  const submit = (event) => {
    const form = event.target;
    if (!form.matches?.('form') || form.noValidate || event.submitter?.formNoValidate) return;
    updateRules(form);
    if (!form.checkValidity()) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  };
  root.addEventListener('invalid', invalid, true);
  root.addEventListener('submit', submit, true);
  for (const type of ['input', 'change', 'beforeinput', 'paste'])
    root.addEventListener(type, changed);
  return () => {
    root.removeEventListener('invalid', invalid, true);
    root.removeEventListener('submit', submit, true);
    for (const type of ['input', 'change', 'beforeinput', 'paste'])
      root.removeEventListener(type, changed);
  };
}
