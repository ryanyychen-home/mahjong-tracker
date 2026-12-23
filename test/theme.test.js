import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { moneyMarkup } from '../public/money.js';

const source = readFileSync(new URL('../public/theme.js', import.meta.url), 'utf8');

function appearance({
  saved = null,
  savedAccent = null,
  dark = false,
  blocked = false,
  installed = false,
  iosStandalone = false,
} = {}) {
  const root = { dataset: {} };
  const controls = ['light', 'system', 'dark'].map((choice) => ({
    dataset: { themeChoice: choice },
    pressed: 'false',
    setAttribute(name, value) {
      if (name === 'aria-pressed') this.pressed = value;
    },
  }));
  const accentControls = ['purple', 'blue', 'teal', 'green', 'amber', 'rose'].map((choice) => ({
    dataset: { accentChoice: choice, accentName: choice },
    pressed: 'false',
    setAttribute(name, value) {
      if (name === 'aria-pressed') this.pressed = value;
    },
  }));
  const accentLabel = { textContent: '' };
  const metaColors = ['', ''];
  const metas = metaColors.map((_, index) => ({
    setAttribute: (name, value) => {
      if (name === 'content') metaColors[index] = value;
    },
  }));
  const documentEvents = new Map();
  const windowEvents = new Map();
  const mediaEvents = new Map();
  const storage = new Map(saved ? [['mahjong-appearance', saved]] : []);
  if (savedAccent !== null) storage.set('mahjong-accent', savedAccent);
  const system = {
    matches: dark,
    addEventListener: (name, fn) => mediaEvents.set(name, fn),
  };
  let displayChange;
  const display = {
    matches: installed,
    addEventListener: (_, fn) => {
      displayChange = fn;
    },
  };
  runInNewContext(source, {
    navigator: { standalone: iosStandalone },
    window: {
      getComputedStyle: () => ({
        getPropertyValue: () => (root.dataset.theme === 'dark' ? '#383b4a' : '#dceee4'),
      }),
      matchMedia: (query) => (query === '(display-mode: standalone)' ? display : system),
      addEventListener: (name, fn) => windowEvents.set(name, fn),
    },
    document: {
      documentElement: root,
      querySelectorAll: (selector) =>
        selector === '[data-theme-choice]'
          ? controls
          : selector === '[data-accent-choice]'
            ? accentControls
            : selector === '[data-accent-label]'
              ? [accentLabel]
              : metas,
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
    accentLabel,
    get accentSelected() {
      return accentControls.find((button) => button.pressed === 'true')?.dataset.accentChoice;
    },
    selectAccent(value) {
      const button = accentControls.find((control) => control.dataset.accentChoice === value);
      documentEvents.get('click')({
        target: { closest: (selector) => (selector === '[data-accent-choice]' ? button : null) },
      });
    },
    otherAccent(value) {
      windowEvents.get('storage')({ key: 'mahjong-accent', newValue: value });
    },
    clearPreferences() {
      storage.clear();
      windowEvents.get('storage')({ key: null, newValue: null });
    },
    displayMode(value) {
      display.matches = value;
      displayChange();
    },
    metaColors,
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
  assert.equal(theme.root.dataset.appearance, 'system');
  theme.systemDark(false);
  assert.equal(theme.root.dataset.theme, 'light');
  theme.select('dark');
  assert.equal(theme.storage.get('mahjong-appearance'), 'dark');
  assert.equal(theme.root.dataset.appearance, 'dark');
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
  assert.equal(theme.root.dataset.appearance, 'light');
});

test('appearance works without browser storage and rejects invalid saved choices', () => {
  const theme = appearance({ dark: true, blocked: true });
  assert.equal(theme.root.dataset.theme, 'dark');
  theme.select('light');
  assert.equal(theme.root.dataset.theme, 'light');
  assert.equal(appearance({ saved: 'invalid', dark: true }).selected, 'system');
});
test('cash results keep explicit win/loss labels with semantic color classes', () => {
  assert.equal(moneyMarkup(25000000n), '<span class="positive">贏 +$25.00</span>');
  assert.equal(moneyMarkup(-25000000n), '<span class="negative">輸 −$25.00</span>');
  assert.equal(moneyMarkup(0n), '<span class="neutral">持平 $0.00</span>');
});

test('browser chrome color follows the tinted page edge for manual and system appearance', () => {
  const theme = appearance({ dark: true });
  assert.deepEqual(theme.metaColors, ['#383b4a', '#383b4a']);
  theme.select('light');
  assert.deepEqual(theme.metaColors, ['#dceee4', '#dceee4']);
  theme.systemDark(true);
  assert.deepEqual(theme.metaColors, ['#dceee4', '#dceee4']);
  theme.select('system');
  assert.deepEqual(theme.metaColors, ['#383b4a', '#383b4a']);
});

test('navigation chooses browser top placement or Home Screen placement before first paint', () => {
  const browser = appearance();
  assert.equal(browser.root.dataset.appDisplay, 'browser');
  browser.displayMode(true);
  assert.equal(browser.root.dataset.appDisplay, 'standalone');
  browser.displayMode(false);
  assert.equal(browser.root.dataset.appDisplay, 'browser');
  assert.equal(appearance({ installed: true }).root.dataset.appDisplay, 'standalone');
  assert.equal(appearance({ iosStandalone: true }).root.dataset.appDisplay, 'standalone');
  assert.equal(appearance({ dark: true }).root.dataset.appDisplay, 'browser');
});

test('accent preferences default to purple, persist immediately, and remain independent of appearance', () => {
  const theme = appearance();
  assert.equal(theme.root.dataset.accent, 'purple');
  for (const color of ['blue', 'teal', 'green', 'amber', 'rose', 'purple']) {
    theme.selectAccent(color);
    assert.equal(theme.root.dataset.accent, color);
    assert.equal(theme.storage.get('mahjong-accent'), color);
    assert.equal(theme.accentSelected, color);
    assert.equal(theme.accentLabel.textContent, color);
    assert.equal(theme.root.dataset.appearance, 'system');
  }
  theme.selectAccent('teal');
  theme.select('dark');
  theme.systemDark(false);
  assert.equal(theme.root.dataset.accent, 'teal');
  assert.equal(theme.root.dataset.theme, 'dark');
  assert.equal(appearance({ savedAccent: 'rose', dark: true }).root.dataset.accent, 'rose');
});

test('accent storage handles invalid values, blocked storage and other browser tabs', () => {
  assert.equal(appearance({ savedAccent: 'invalid' }).root.dataset.accent, 'purple');
  const blocked = appearance({ blocked: true, savedAccent: 'blue' });
  assert.equal(blocked.root.dataset.accent, 'purple');
  blocked.selectAccent('amber');
  assert.equal(blocked.root.dataset.accent, 'amber');
  const theme = appearance({ saved: 'dark', savedAccent: 'teal' });
  theme.otherAccent('blue');
  assert.equal(theme.root.dataset.accent, 'blue');
  assert.equal(theme.root.dataset.theme, 'dark');
  theme.otherTab('light');
  assert.equal(theme.root.dataset.accent, 'blue');
  theme.otherAccent(null);
  assert.equal(theme.root.dataset.accent, 'purple');
  theme.selectAccent('rose');
  theme.clearPreferences();
  assert.equal(theme.root.dataset.accent, 'purple');
  assert.equal(theme.root.dataset.appearance, 'system');
});
