import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { enableCentsInput } from '../public/cents-input.js';

function setup(t) {
  const dom = new JSDOM('<input type="text" inputmode="numeric">');
  t.after(() => dom.window.close());
  const input = dom.window.document.querySelector('input');
  const entry = enableCentsInput(input);
  const type = (data, inputType = 'insertText') =>
    input.dispatchEvent(
      new dom.window.InputEvent('beforeinput', {
        inputType,
        data,
        bubbles: true,
        cancelable: true,
      }),
    );
  const paste = (text) => {
    const event = new dom.window.Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', { value: { getData: () => text } });
    input.dispatchEvent(event);
  };
  return { input, entry, type, paste, dom };
}

test('amount entry fills cents first, shifts digits, and backspaces without moving the decimal', (t) => {
  const { input, type, entry } = setup(t);
  assert.equal(input.value, '0.00');
  for (const [digit, value] of [
    ['1', '0.01'],
    ['2', '0.12'],
    ['3', '1.23'],
    ['4', '12.34'],
  ]) {
    type(digit);
    assert.equal(input.value, value);
  }
  type(null, 'deleteContentBackward');
  assert.equal(input.value, '1.23');
  input.select();
  type('5');
  assert.equal(input.value, '0.05');
  input.select();
  type(null, 'deleteContentBackward');
  assert.equal(input.value, '0.00');
  type('.');
  type('-');
  type('e');
  assert.equal(input.value, '0.00');
  entry.reset();
  assert.equal(input.value, '0.00');
});

test('pasted decimal amounts keep their value and invalid or oversized amounts cannot silently submit', (t) => {
  const { input, type, paste, entry } = setup(t);
  paste('$1,234.56');
  assert.equal(input.value, '1234.56');
  paste('.5');
  assert.equal(input.value, '0.50');
  paste('123');
  assert.equal(input.value, '1.23');
  paste('12.345');
  assert.equal(input.validity.valid, false);
  assert.equal(input.value, '1.23');
  entry.reset();
  assert.equal(input.validity.valid, true);
  paste('999999999999.99');
  assert.equal(input.validity.valid, true);
  type('9');
  assert.equal(input.validity.valid, false);
  assert.equal(input.value, '999999999999.99');
  type(null, 'deleteContentBackward');
  assert.equal(input.validity.valid, true);
  assert.equal(input.value, '99999999999.99');
});
