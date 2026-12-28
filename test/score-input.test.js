import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { resultForm, inlineScoreForm, pointsFromForm } from '../public/session-ui.js';
import { enableScoreSignControls, syncScoreSign, growResultNote } from '../public/score-input.js';

function fixture(points = null) {
  const session = { id: 's', recording_mode: 'ranges', total_rounds: 1 };
  const player = { id: 'p', points, entries: [] };
  const dom = new JSDOM(resultForm(session, player));
  const doc = dom.window.document,
    form = doc.querySelector('form');
  const dispose = enableScoreSignControls(doc);
  return {
    dom,
    doc,
    form,
    input: form.elements.magnitude,
    button: form.querySelector('[data-score-sign]'),
    dispose,
    session,
    player,
  };
}

test('sign toggles preserve digits, selection and numeric input focus without submitting the form', () => {
  const f = fixture();
  let submitted = 0;
  f.form.addEventListener('submit', () => submitted++);
  assert.equal(f.input.type, 'text');
  assert.equal(f.input.inputMode, 'numeric');
  assert.equal(f.input.pattern, '[0-9]*');
  assert.equal(f.input.maxLength, 9);
  f.input.value = '120';
  f.input.focus();
  f.input.setSelectionRange(1, 2);
  const press = new f.dom.window.MouseEvent('pointerdown', {
    bubbles: true,
    cancelable: true,
    button: 0,
  });
  f.button.dispatchEvent(press);
  assert.equal(press.defaultPrevented, true);
  assert.equal(f.doc.activeElement, f.input);
  f.button.click();
  assert.equal(f.form.elements.outcome.value, 'loss');
  assert.equal(f.button.textContent.trim(), '−');
  assert.equal(f.button.getAttribute('aria-pressed'), 'true');
  assert.equal(f.input.value, '120');
  assert.equal(f.input.selectionStart, 1);
  assert.equal(f.input.selectionEnd, 2);
  assert.equal(f.doc.activeElement, f.input);
  assert.equal(f.form.dataset.dirty, 'true');
  assert.equal(pointsFromForm(new f.dom.window.FormData(f.form)), '-120');
  f.button.click();
  assert.equal(pointsFromForm(new f.dom.window.FormData(f.form)), '120');
  assert.equal(submitted, 0);
  f.dispose();
  f.dom.window.close();
});

test('existing losses restore the minus sign and zero is neutral for either sign', () => {
  const f = fixture(-12000);
  assert.equal(f.input.value, '120');
  assert.equal(f.button.textContent.trim(), '−');
  assert.equal(f.button.getAttribute('aria-pressed'), 'true');
  f.input.value = '0';
  f.input.dispatchEvent(new f.dom.window.Event('input', { bubbles: true }));
  const field = f.form.querySelector('[data-score-sign-field]');
  assert.equal(field.dataset.zero, 'true');
  assert.equal(pointsFromForm(new f.dom.window.FormData(f.form)), '0');
  f.button.click();
  assert.equal(field.dataset.zero, 'true');
  assert.equal(pointsFromForm(new f.dom.window.FormData(f.form)), '0');
  f.input.value = '25';
  f.input.dispatchEvent(new f.dom.window.Event('input', { bubbles: true }));
  assert.equal(field.dataset.zero, 'false');
  f.form.elements.outcome.value = 'loss';
  syncScoreSign(f.form);
  assert.equal(field.dataset.outcome, 'loss');
  f.dispose();
  f.button.click();
  assert.equal(f.form.elements.outcome.value, 'loss');
  f.dom.window.close();
});

test('discard icon retains draft cancellation without invoking deletion of saved results', () => {
  const f = fixture();
  const html = inlineScoreForm(f.session, f.player);
  const doc = new JSDOM(html).window.document;
  const discard = doc.querySelector('[data-cancel-score]');
  assert.equal(discard.type, 'button');
  assert.equal(discard.getAttribute('aria-label'), '放棄編輯');
  assert.ok(discard.querySelector('svg'));
  assert.equal(discard.hasAttribute('data-action'), false);
  f.dispose();
  f.dom.window.close();
});

test('score input rejects letters, signs, decimals, exponent notation and invalid pastes without changing digits', () => {
  const f = fixture();
  f.input.value = '120';
  f.input.focus();
  f.input.setSelectionRange(3, 3);
  for (const text of ['.', '-', '+', 'e', 'a', '12.5', '1e3']) {
    const event = new f.dom.window.InputEvent('beforeinput', {
      bubbles: true,
      cancelable: true,
      inputType: 'insertText',
      data: text,
    });
    f.input.dispatchEvent(event);
    assert.equal(event.defaultPrevented, true, text);
    assert.equal(f.input.value, '120');
  }
  const paste = (text) => {
    const event = new f.dom.window.Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', { value: { getData: () => text } });
    f.input.dispatchEvent(event);
    return event;
  };
  for (const text of ['12.5', '-120', '1,200', 'abc', '1e3']) {
    assert.equal(paste(text).defaultPrevented, true);
    assert.equal(f.input.value, '120');
  }
  f.input.setSelectionRange(0, 3);
  paste('250');
  assert.equal(f.input.value, '250');
  f.input.value = '12.5';
  f.input.dispatchEvent(new f.dom.window.Event('input', { bubbles: true }));
  assert.equal(
    f.input.value,
    '250',
    'autofill or other unsupported insertion restores the last valid value',
  );
  const dot = new f.dom.window.KeyboardEvent('keydown', {
    bubbles: true,
    cancelable: true,
    key: '.',
  });
  f.input.dispatchEvent(dot);
  assert.equal(dot.defaultPrevented, true);
  const backspace = new f.dom.window.KeyboardEvent('keydown', {
    bubbles: true,
    cancelable: true,
    key: 'Backspace',
  });
  f.input.dispatchEvent(backspace);
  assert.equal(backspace.defaultPrevented, false);
  const selectAll = new f.dom.window.KeyboardEvent('keydown', {
    bubbles: true,
    cancelable: true,
    key: 'a',
    metaKey: true,
  });
  f.input.dispatchEvent(selectAll);
  assert.equal(selectAll.defaultPrevented, false);
  f.dispose();
  f.dom.window.close();
});

test('leading zeros normalize while typing and pasting, preserving zero, sign and caret', () => {
  const f = fixture(-100);
  for (const [raw, expected] of [
    ['009', '9'],
    ['000', '0'],
    ['09', '9'],
    ['000120', '120'],
    ['', ''],
  ]) {
    f.input.value = raw;
    f.input.setSelectionRange(raw.length, raw.length);
    f.input.dispatchEvent(new f.dom.window.Event('input', { bubbles: true }));
    assert.equal(f.input.value, expected);
    assert.equal(f.input.selectionStart, expected.length);
    assert.equal(f.form.elements.outcome.value, 'loss');
  }
  const insertion = new f.dom.window.InputEvent('beforeinput', {
    bubbles: true,
    cancelable: true,
    inputType: 'insertText',
    data: '0000000009',
  });
  f.input.dispatchEvent(insertion);
  assert.equal(insertion.defaultPrevented, true);
  assert.equal(f.input.value, '9');
  f.input.select();
  const paste = new f.dom.window.Event('paste', { bubbles: true, cancelable: true });
  Object.defineProperty(paste, 'clipboardData', { value: { getData: () => '000000000123456789' } });
  f.input.dispatchEvent(paste);
  assert.equal(f.input.value, '123456789');
  assert.equal(f.input.selectionStart, 9);
  f.dispose();
  f.dom.window.close();
});

test('notes grow and shrink from one row without changing text or collapsing the surrounding layout during measurement', () => {
  const dom = new JSDOM(
    '<div style="min-height: 12px"><label>心得</label><textarea data-autogrow-note rows="1" style="border:1px solid"></textarea></div>',
  );
  const input = dom.window.document.querySelector('textarea'),
    parent = input.parentElement;
  Object.defineProperty(input, 'clientWidth', { value: 300 });
  parent.getBoundingClientRect = () => ({ height: 150 });
  Object.defineProperty(input, 'scrollHeight', {
    get: () => {
      assert.equal(parent.style.minHeight, '150px', 'measurement keeps the previous flow height');
      return Math.max(42, input.value.split('\n').length * 24 + 16);
    },
  });
  growResultNote(input);
  assert.equal(input.style.height, '44px');
  input.value = 'First\nSecond\nThird';
  growResultNote(input);
  assert.equal(input.style.height, '90px');
  assert.equal(input.value, 'First\nSecond\nThird');
  input.value = 'Short';
  growResultNote(input);
  assert.equal(input.style.height, '44px');
  assert.equal(parent.style.minHeight, '12px');
  assert.equal(input.rows, 1);
  dom.window.close();
});
