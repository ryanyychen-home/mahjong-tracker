import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPopupLayers } from '../public/popup-layers.js';

function fixture() {
  let content = null,
    visible = false;
  const layers = createPopupLayers({
    capture: () => content,
    restore: (saved) => {
      content = saved;
      visible = true;
    },
    display: (next) => {
      content = next;
      visible = true;
    },
    hide: () => {
      visible = false;
      layers.nativeClosed();
    },
  });
  return {
    layers,
    get content() {
      return content;
    },
    get visible() {
      return visible;
    },
  };
}

test('nested dismissals return one layer and preserve the actual parent draft and handlers', () => {
  const f = fixture();
  const admin = { title: 'Admin' };
  const manager = { title: 'Announcements' };
  const editor = { title: 'Editor', draft: 'An unfinished announcement', onSubmit() {} };
  f.layers.show(admin);
  f.layers.show(manager);
  f.layers.show(editor);
  f.layers.show({ title: 'Preview' });
  assert.equal(f.layers.depth, 4);
  f.layers.back();
  assert.equal(f.content, editor);
  assert.equal(f.content.draft, 'An unfinished announcement');
  assert.equal(f.content.onSubmit, editor.onSubmit);
  assert.equal(f.visible, true);
  f.layers.back();
  assert.equal(f.content, manager);
  f.layers.show({ title: 'Remove confirmation' });
  f.layers.back();
  assert.equal(f.content, manager);
  f.layers.back();
  assert.equal(f.content, admin);
  f.layers.back();
  assert.equal(f.layers.depth, 0);
  assert.equal(f.visible, false);
});

test('changing tabs in a popup replaces the current screen rather than creating extra layers', () => {
  const f = fixture();
  f.layers.show({ title: 'Parent' });
  f.layers.show({ title: 'Most frequent' });
  f.layers.show({ title: 'Lucky companion' }, { replace: true });
  f.layers.show({ title: 'Nemesis' }, { replace: true });
  assert.equal(f.layers.depth, 2);
  f.layers.back();
  assert.equal(f.content.title, 'Parent');
});

test('a native dialog close returns to its parent; explicit completion can clear the entire flow', () => {
  const f = fixture();
  f.layers.show({ title: 'Parent' });
  f.layers.show({ title: 'Child' });
  f.layers.nativeClosed();
  assert.equal(f.content.title, 'Parent');
  assert.equal(f.visible, true);
  f.layers.show({ title: 'Child' });
  f.layers.close();
  assert.equal(f.layers.depth, 0);
  assert.equal(f.visible, false);
  f.layers.show({ title: 'Fresh flow' });
  f.layers.back();
  assert.equal(f.layers.depth, 0);
  assert.equal(f.visible, false, 'an old parent must never reappear');
});
