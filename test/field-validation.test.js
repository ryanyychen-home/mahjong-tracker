import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { enableFieldValidation, showFieldWarning } from '../public/field-validation.js';
import { enableCentsInput } from '../public/cents-input.js';

function setup(t, html) {
  const dom = new JSDOM(html);
  const doc = dom.window.document;
  const dispose = enableFieldValidation(doc);
  t.after(() => {
    dispose();
    dom.window.close();
  });
  const change = (field) => field.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  const submit = (form) =>
    form.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
  return { dom, doc, change, submit };
}

test('all field types receive nearby warnings instead of native bubbles and focus the first invalid field', (t) => {
  const { doc } = setup(
    t,
    `<form>
    <label for="payer">付款人</label><div class="payment-select-field"><select id="payer" name="payer" required><option value="">請選擇</option><option value="a">Alice</option></select><svg></svg></div>
    <label for="amount">金額</label><input id="amount" type="number" min="1" value="0">
    <label for="note">備註</label><textarea id="note" required></textarea>
    <label><input id="ack" type="checkbox" required>確認</label>
    <input required disabled><input type="hidden" required>
  </form>`,
  );
  let nativeBubble = false;
  doc.addEventListener(
    'invalid',
    (e) => {
      if (!e.defaultPrevented) nativeBubble = true;
    },
    true,
  );
  const form = doc.querySelector('form');
  assert.equal(form.checkValidity(), false);
  assert.equal(nativeBubble, false);
  assert.equal(doc.querySelectorAll('.field-warning:not([hidden])').length, 4);
  assert.equal(doc.activeElement.id, 'payer');
  const payer = doc.querySelector('#payer');
  const warning = doc.getElementById(payer.getAttribute('aria-describedby'));
  assert.equal(warning.textContent, '請選擇付款人。');
  assert.equal(warning.previousElementSibling.className, 'payment-select-field');
  for (const id of ['payer', 'amount', 'note', 'ack'])
    assert.equal(doc.getElementById(id).getAttribute('aria-invalid'), 'true');
  form.checkValidity();
  assert.equal(doc.querySelectorAll('.field-warning').length, 4, 'repeat attempts reuse warnings');
});

test('warnings remain on focus or unchanged values and clear once the value changes', (t) => {
  const { doc, change } = setup(
    t,
    '<label for="field">名稱</label><input id="field" required aria-describedby="help existing"><small id="help">提示</small><p id="existing" class="field-warning" hidden></p>',
  );
  const field = doc.querySelector('input');
  field.checkValidity();
  field.focus();
  change(field);
  assert.equal(field.getAttribute('aria-invalid'), 'true');
  field.value = 'Alice';
  change(field);
  assert.equal(field.getAttribute('aria-invalid'), 'false');
  assert.equal(doc.getElementById('existing').hidden, true);
  assert.equal(field.getAttribute('aria-describedby'), 'help existing');
  showFieldWarning(field, '此名稱已被使用。');
  change(field);
  assert.equal(field.getAttribute('aria-invalid'), 'true');
  field.value = 'Bob';
  change(field);
  assert.equal(field.getAttribute('aria-invalid'), 'false');
});

test('custom payment rules prevent submission and cents-first changes clear amount warnings', (t) => {
  const { dom, doc, change, submit } = setup(
    t,
    `<form id="form">
    <input id="payer" value="a"><select id="payee" data-different-from="payer"><option value="a">Alice</option><option value="b">Bob</option></select>
    <input id="money" data-positive-amount>
  </form>`,
  );
  const form = doc.querySelector('form'),
    money = doc.querySelector('#money'),
    payee = doc.querySelector('#payee');
  enableCentsInput(money);
  let submitted = 0;
  form.addEventListener('submit', () => submitted++);
  assert.equal(submit(form), false);
  assert.equal(submitted, 0);
  assert.equal(payee.getAttribute('aria-invalid'), 'true');
  assert.equal(money.getAttribute('aria-invalid'), 'true');
  payee.value = 'b';
  change(payee);
  money.dispatchEvent(
    new dom.window.InputEvent('beforeinput', {
      inputType: 'insertText',
      data: '1',
      bubbles: true,
      cancelable: true,
    }),
  );
  assert.equal(money.value, '0.01');
  assert.equal(money.getAttribute('aria-invalid'), 'false');
  assert.equal(payee.getAttribute('aria-invalid'), 'false');
  assert.equal(submit(form), true);
  assert.equal(submitted, 1);
});

test('payment amount fields enforce the one-dollar minimum without affecting other positive amounts', (t) => {
  const { doc, change, submit } = setup(
    t,
    '<form><input data-positive-amount data-payment-amount name="actualAmount" /></form>',
  );
  const form = doc.querySelector('form'),
    input = doc.querySelector('input');
  for (const value of ['0.00', '0.01', '0.50', '0.99']) {
    input.value = value;
    change(input);
    assert.equal(submit(form), false);
    assert.equal(input.validationMessage, '每筆付款至少需 $1.00。');
  }
  input.value = '1.00';
  change(input);
  assert.equal(submit(form), true);
  assert.equal(input.validity.valid, true);
});

test('dynamic fields and externally associated form inputs use the shared validation', (t) => {
  const { doc, submit } = setup(t, '<form id="payment"></form>');
  const field = doc.createElement('input');
  field.setAttribute('form', 'payment');
  field.required = true;
  doc.body.append(field);
  assert.equal(submit(doc.querySelector('form')), false);
  assert.equal(field.getAttribute('aria-invalid'), 'true');
  assert.equal(field.nextElementSibling.className, 'field-warning');
  field.disabled = true;
  assert.equal(submit(doc.querySelector('form')), true);
});
