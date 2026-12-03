import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { moneyMarkup } from '../public/money.js';

const source = readFileSync(new URL('../public/theme.js', import.meta.url), 'utf8');

function appearance({ saved = null, dark = false, blocked = false } = {}) {
  const root = { dataset: {} };
  const controls = ['light', 'system', 'dark'].map((choice) => ({
    dataset: { themeChoice: choice },
    pressed: 'false',
    setAttribute(name, value) {
      if (name === 'aria-pressed') this.pressed = value;
    },
  }));
  const cycle = {
    dataset: {},
    setAttribute(name, value) {
      this[name] = value;
    },
  };
  const documentEvents = new Map();
  const windowEvents = new Map();
  const mediaEvents = new Map();
  const storage = new Map(saved ? [['mahjong-appearance', saved]] : []);
  const system = {
    matches: dark,
    addEventListener: (name, fn) => mediaEvents.set(name, fn),
  };
  runInNewContext(source, {
    window: {
      matchMedia: () => system,
      addEventListener: (name, fn) => windowEvents.set(name, fn),
    },
    document: {
      documentElement: root,
      querySelectorAll: (selector) => (selector === '[data-theme-choice]' ? controls : [cycle]),
      addEventListener: (name, fn) => documentEvents.set(name, fn),
    },
    localStorage: {
      getItem: (key) => {
        if (blocked) throw new Error('Storage disabled');
        return storage.get(key) ?? null;
      },
      setItem: (key, value) => {
        if (blocked) throw new Error('Storage disabled');
        storage.set(key, value);
      },
    },
  });
  return {
    root,
    get selected() {
      return controls.find((button) => button.pressed === 'true')?.dataset.themeChoice;
    },
    storage,
    select(value) {
      const button = controls.find((control) => control.dataset.themeChoice === value);
      documentEvents.get('click')({
        target: { closest: (selector) => (selector === '[data-theme-choice]' ? button : null) },
      });
    },
    cycle() {
      documentEvents.get('click')({
        target: { closest: (selector) => (selector === '[data-theme-cycle]' ? cycle : null) },
      });
    },
    get cycleMode() {
      return cycle.dataset.themeMode;
    },
    systemDark(value) {
      system.matches = value;
      mediaEvents.get('change')();
    },
    otherTab(value) {
      windowEvents.get('storage')({ key: 'mahjong-appearance', newValue: value });
    },
  };
}

test('default appearance follows live system changes and remembers manual overrides', () => {
  const theme = appearance({ dark: true });
  assert.equal(theme.root.dataset.theme, 'dark');
  assert.equal(theme.selected, 'system');
  theme.systemDark(false);
  assert.equal(theme.root.dataset.theme, 'light');
  theme.select('dark');
  assert.equal(theme.storage.get('mahjong-appearance'), 'dark');
  theme.systemDark(false);
  assert.equal(theme.root.dataset.theme, 'dark');
  assert.equal(appearance({ saved: 'dark' }).root.dataset.theme, 'dark');
  theme.select('system');
  assert.equal(theme.root.dataset.theme, 'light');
  theme.systemDark(true);
  assert.equal(theme.root.dataset.theme, 'dark');
  theme.otherTab('light');
  assert.equal(theme.root.dataset.theme, 'light');
  assert.equal(theme.selected, 'light');
});

test('appearance works without browser storage and rejects invalid saved choices', () => {
  const theme = appearance({ dark: true, blocked: true });
  assert.equal(theme.root.dataset.theme, 'dark');
  theme.select('light');
  assert.equal(theme.root.dataset.theme, 'light');
  assert.equal(appearance({ saved: 'invalid', dark: true }).selected, 'system');
});
test('compact mobile control cycles light, system, dark and persists the preference', () => {
  const theme = appearance({ saved: 'light', dark: true });
  theme.cycle();
  assert.equal(theme.cycleMode, 'system');
  assert.equal(theme.root.dataset.theme, 'dark');
  theme.cycle();
  assert.equal(theme.cycleMode, 'dark');
  theme.cycle();
  assert.equal(theme.cycleMode, 'light');
  assert.equal(theme.storage.get('mahjong-appearance'), 'light');
  theme.otherTab('system');
  assert.equal(theme.cycleMode, 'system');
});

test('cash results keep explicit win/loss labels with semantic color classes', () => {
  assert.equal(moneyMarkup(25000000n), '<span class="positive">贏 +$25.00</span>');
  assert.equal(moneyMarkup(-25000000n), '<span class="negative">輸 −$25.00</span>');
  assert.equal(moneyMarkup(0n), '<span class="neutral">持平 $0.00</span>');
});
