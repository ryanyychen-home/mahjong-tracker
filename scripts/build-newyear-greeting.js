// Editable vector spark trails; emitted SVG is embedded by the shared CSS asset loader.
import { writeFile } from 'node:fs/promises';
import { format, resolveConfig } from 'prettier';

const svgFormat = {
  ...(await resolveConfig(new URL('../public/newyear-greeting-sparklers.svg', import.meta.url))),
  parser: 'html',
};

let seed = 2027;
const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
const n = (value) => Number(value.toFixed(1));
const paths = [];
const samples = [];
let current;
let start;
const move = (x, y) => {
  current = [x, y];
  start = current;
  paths.push(`M${x} ${y}`);
};
const sampleLine = (to) => {
  const from = current;
  const count = Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]));
  for (let i = 1; i <= count; i++) samples.push(from.map((v, k) => v + (to[k] - v) * (i / count)));
  current = to;
};
const line = (x, y) => {
  paths.push(`L${x} ${y}`);
  sampleLine([x, y]);
};
const curve = (x1, y1, x2, y2, x, y) => {
  paths.push(`C${x1} ${y1} ${x2} ${y2} ${x} ${y}`);
  const [a, b] = current;
  for (let i = 1; i <= 50; i++) {
    const t = i / 50,
      u = 1 - t;
    samples.push([
      u ** 3 * a + 3 * u ** 2 * t * x1 + 3 * u * t ** 2 * x2 + t ** 3 * x,
      u ** 3 * b + 3 * u ** 2 * t * y1 + 3 * u * t ** 2 * y2 + t ** 3 * y,
    ]);
  }
  current = [x, y];
};
move(14, 31);
curve(12, 10, 45, 9, 46, 29);
curve(47, 45, 19, 54, 17, 72);
line(49, 72);
move(65, 31);
curve(65, 6, 95, 6, 95, 31);
line(95, 54);
curve(95, 79, 65, 79, 65, 54);
line(...start);
move(113, 31);
curve(111, 10, 144, 9, 145, 29);
curve(146, 45, 118, 54, 116, 72);
line(148, 72);
move(164, 16);
line(197, 16);
line(172, 72);

const dust = [[], [], []];
const falling = [];
for (let i = 0; i < samples.length; i++) {
  const [x, y] = samples[i];
  const next = samples[Math.min(i + 1, samples.length - 1)];
  const tangent = Math.atan2(next[1] - y, next[0] - x);
  const angle = tangent + ((random() > 0.5 ? 1 : -1) * Math.PI) / 2 + (random() - 0.5) * 0.6;
  const radius = 1.2 + random() * 2;
  const px = x + Math.cos(angle) * radius,
    py = y + Math.sin(angle) * radius;
  const length = 1.2 + random() * 5;
  dust[i % 3].push(
    `M${n(px)} ${n(py)}l${n(Math.cos(angle) * length)} ${n(Math.sin(angle) * length)}`,
  );
  if (i % 6 === 0)
    falling.push(
      `M${n(px)} ${n(py)}q${n((random() - 0.5) * 3)} ${n(3 + random() * 3)} ${n((random() - 0.5) * 4)} ${n(6 + random() * 5)}`,
    );
}
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="230" height="183" viewBox="-10 -85 230 183">
<title>2027 drawn in dense gold firework sparks</title>
<defs><path id="year" d="${paths.join('')}"/><filter id="glow" x="-15%" y="-25%" width="130%" height="150%"><feGaussianBlur stdDeviation="1.1"/></filter><filter id="embers" x="-15%" y="-25%" width="130%" height="150%"><feTurbulence type="fractalNoise" baseFrequency="1.4" numOctaves="1" seed="2027" result="noise"/><feColorMatrix in="noise" type="matrix" values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 6 0 0 0 -2.5" result="grains"/><feComposite in="SourceGraphic" in2="grains" operator="in"/></filter></defs>
<g fill="none" stroke-linecap="round" stroke-linejoin="round">
<use href="#year" stroke="#e2b05b" stroke-width="7" opacity=".3" filter="url(#glow)"/>
<use href="#year" stroke="#efc275" stroke-width="8" filter="url(#embers)"/>
<use href="#year" stroke="#f3d194" stroke-width="2.4"/>
<use href="#year" stroke="#fff9df" stroke-width="1.5" stroke-dasharray="3 .5 .6 .3"/>
<path d="${falling.join('')}" stroke="#e8b867" stroke-width=".35" opacity=".65"/>
${dust.map((d, i) => `<path d="${d.join('')}" stroke="${['#efc275', '#ffe7b0', '#fff9df'][i]}" stroke-width="${[0.4, 0.5, 0.3][i]}" opacity="${[0.75, 0.85, 0.9][i]}"/>`).join('')}
<path d="M11 30h7m-3.5-3.5v7M141 29h7m-3.5-3.5v7M192 16h7m-3.5-3.5v7M46 72h7m-3.5-3.5v7" stroke="#fffbed" stroke-width=".75"/>
</g></svg>`;
await writeFile(
  new URL('../public/newyear-greeting-sparklers.svg', import.meta.url),
  await format(svg, svgFormat),
);

// Separate layered vectors preserve hundreds of trails without exceeding the
// shared stylesheet loader's per-decoration inline budget.
async function buildBurst(side, cx, cy, radius, phase, opacity = 1) {
  const trails = [[], [], []];
  const embers = [[], []];
  const count = 108;
  for (let i = 0; i < count; i++) {
    const inner = i >= 80;
    const angle = (i / (inner ? 28 : 80)) * Math.PI * 2 + phase + (random() - 0.5) * 0.07;
    const length = radius * (inner ? 0.25 + random() * 0.35 : 0.7 + random() * 0.3);
    const fall = 3 + random() * 7;
    const lean = (random() - 0.5) * 3;
    const points = [
      [cx, cy],
      [cx + Math.cos(angle) * length * 0.42, cy + Math.sin(angle) * length * 0.42],
      [
        cx + Math.cos(angle) * length * 0.9 + lean,
        cy + Math.sin(angle) * length * 0.8 + fall * 0.2,
      ],
      [cx + Math.cos(angle) * length + lean, cy + Math.sin(angle) * length * 0.82 + fall],
    ];
    const at = (t) => {
      const u = 1 - t;
      return [0, 1].map(
        (k) =>
          u ** 3 * points[0][k] +
          3 * u * u * t * points[1][k] +
          3 * u * t * t * points[2][k] +
          t ** 3 * points[3][k],
      );
    };
    const start = at(0.05 + random() * 0.05);
    trails[i % 3].push(
      `M${n(start[0])} ${n(start[1])}C${points
        .slice(1)
        .map((p) => p.map(n).join(' '))
        .join(' ')}`,
    );
    for (let j = 0; j < 3; j++) {
      const t = 0.3 + random() * 0.7;
      const [x, y] = at(t);
      const delta = 0.12 + random() * 0.5;
      embers[j % 2].push(
        `M${n(x + (random() - 0.5) * 0.8)} ${n(y)}l${n((random() - 0.5) * 0.4)} ${n(delta)}`,
      );
    }
  }
  const art = `<svg xmlns="http://www.w3.org/2000/svg" width="230" height="183" viewBox="-10 -85 230 183" opacity="${opacity}">
<title>Fine curved golden firework trails and scattered embers</title>
<defs>
${trails.map((d, i) => `<path id="trail${i}" d="${d.join('')}"/>`).join('')}
<filter id="halo" x="-25%" y="-25%" width="150%" height="150%"><feGaussianBlur stdDeviation=".55"/></filter>
<radialGradient id="core"><stop stop-color="#fff4d5" stop-opacity=".85"/><stop offset="1" stop-color="#edba72" stop-opacity="0"/></radialGradient>
<linearGradient id="depth-fade" gradientUnits="userSpaceOnUse" x1="0" y1="4" x2="0" y2="28"><stop stop-color="white"/><stop offset="1" stop-color="white" stop-opacity=".25"/></linearGradient><mask id="behind-digits" maskUnits="userSpaceOnUse" x="-10" y="-85" width="230" height="183"><rect x="-10" y="-85" width="230" height="183" fill="url(#depth-fade)"/></mask>
</defs>
<g mask="url(#behind-digits)">
<g id="burst-trails" fill="none" stroke-linecap="round">
${trails.map((_, i) => `<use href="#trail${i}" stroke="#c58c43" stroke-width="1" opacity=".18" filter="url(#halo)"/><use href="#trail${i}" stroke="${['#d6a45e', '#f0cc8d', '#ffe7b6'][i]}" stroke-width="${[0.24, 0.3, 0.2][i]}" stroke-dasharray="1.4 .25 .3 .35" opacity="${[0.65, 0.85, 0.75][i]}"/>`).join('')}
${embers.map((d, i) => `<path d="${d.join('')}" stroke="${i ? '#fff3d4' : '#f3cd87'}" stroke-width="${i ? 0.3 : 0.4}" opacity=".85"/>`).join('')}
</g>
<use href="#burst-trails" transform="rotate(1.7 ${cx} ${cy})" opacity=".75"/>
<use href="#burst-trails" transform="translate(${cx} ${cy}) rotate(-1.5) scale(.96) translate(${-cx} ${-cy})" opacity=".6"/>
<circle cx="${cx}" cy="${cy}" r="3" fill="url(#core)"/>
<circle cx="${cx}" cy="${cy}" r=".7" fill="#fff8e5"/>
</g></svg>`;
  await writeFile(
    new URL(`../public/newyear-greeting-burst-${side}.svg`, import.meta.url),
    await format(art, svgFormat),
  );
}
await buildBurst('right', 138, -6, 57, 0.3, 0.82);
await buildBurst('center', 87, -15, 73, 0.05, 1);
console.log('Built three native SVG ornament layers; no raster image is loaded.');
