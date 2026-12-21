import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
test('pointer focus is distinguishable from keyboard focus without blurring controls', () => {
  const events = {};
  const root = { dataset: {} };
  runInNewContext(readFileSync(new URL('../public/focus-modality.js', import.meta.url), 'utf8'), {
    document: {
      documentElement: root,
      addEventListener: (name, callback) => (events[name] = callback),
    },
  });
  events.pointerdown();
  assert.equal(root.dataset.inputModality, 'pointer');
  events.keydown({ key: 'Tab' });
  assert.equal(root.dataset.inputModality, 'keyboard');
  events.pointerdown();
  events.keydown({ key: 'r', metaKey: true });
  assert.equal(root.dataset.inputModality, 'pointer');
  events.keydown({ key: 'ArrowRight' });
  assert.equal(root.dataset.inputModality, 'keyboard');
});
