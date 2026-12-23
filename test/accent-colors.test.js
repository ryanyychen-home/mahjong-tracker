import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../styles/input.css', import.meta.url), 'utf8');
const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((offset) => {
    const channel = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (first, second) => {
  const [low, high] = [luminance(first), luminance(second)].sort((a, b) => a - b);
  return (high + 0.05) / (low + 0.05);
};

const mix = (first, second, weight) =>
  '#' +
  [1, 3, 5]
    .map((offset) =>
      Math.round(
        parseInt(first.slice(offset, offset + 2), 16) * weight +
          parseInt(second.slice(offset, offset + 2), 16) * (1 - weight),
      )
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');

test('every accent maintains readable primary controls and visible focus in both appearances', () => {
  for (const name of ['purple', 'blue', 'teal', 'green', 'amber', 'rose']) {
    const block = css.match(new RegExp(`:root\\[data-accent='${name}'\\][^{]*\\{([^}]+)`))?.[1];
    assert.ok(block, name);
    const colors = Object.fromEntries(
      [...block.matchAll(/--accent-([\w-]+): (#[0-9a-f]{6})/g)].map((match) => [
        match[1],
        match[2],
      ]),
    );
    for (const [mode, paper, card] of [
      ['light', '#e5f4eb', '#f6fbf8'],
      ['dark', '#3c4050', '#484d60'],
    ]) {
      const ink = colors[`ink-${mode}`];
      for (const background of [colors[`soft-${mode}`], colors[`hover-${mode}`], paper, card])
        assert.ok(contrast(ink, background) >= 4.5, `${name} ${mode}: primary text contrast`);
      const highlight = mix(colors[`soft-${mode}`], card, 0.72);
      const foregrounds =
        mode === 'light' ? ['#39423f', '#17603f', '#ab2945'] : ['#f0f1f8', '#a4e8bd', '#ffb2c1'];
      for (const foreground of foregrounds)
        assert.ok(
          contrast(foreground, highlight) >= 4.5,
          `${name} ${mode}: highlighted result contrast`,
        );
      assert.ok(contrast(colors[`focus-${mode}`], card) >= 3, `${name} ${mode}: focus contrast`);
    }
  }
});
