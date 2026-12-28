import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { growResultNote } from '../public/result-notes.js';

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
