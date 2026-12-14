import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitPlayerTitle } from '../public/title-sizing.js';

test('long tags shrink to their available content width and regain normal size when space returns', () => {
  const text = { style: { fontSize: '' }, getBoundingClientRect: () => ({ width: 72 }) };
  const tag = { clientWidth: 60, querySelector: () => text };
  const style = () => ({ fontSize: '12px', paddingLeft: '6px', paddingRight: '6px' });
  fitPlayerTitle(tag, style);
  assert.equal(text.style.fontSize, '8px');
  tag.clientWidth = 100;
  fitPlayerTitle(tag, style);
  assert.equal(text.style.fontSize, '');
});

test('sizing respects contextual base font size and defers hidden tags until they are visible', () => {
  const text = { style: { fontSize: '' }, getBoundingClientRect: () => ({ width: 63 }) };
  const tag = { clientWidth: 50, querySelector: () => text };
  const style = () => ({ fontSize: '9px', paddingLeft: '4px', paddingRight: '4px' });
  fitPlayerTitle(tag, style);
  assert.equal(text.style.fontSize, '6px');
  tag.clientWidth = 0;
  fitPlayerTitle(tag, style);
  assert.equal(text.style.fontSize, '6px');
  tag.clientWidth = 100;
  fitPlayerTitle(tag, style);
  assert.equal(text.style.fontSize, '');
});
