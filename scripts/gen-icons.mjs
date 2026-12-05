// Renders the interim PWA icons from the logo mark (the gold tile from `.wordmark::before`
// in src/styles/base.css) with Playwright's chromium. Task 16 replaces public/icons/*.png.
// Usage: node scripts/gen-icons.mjs
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const out = resolve(dirname(fileURLToPath(import.meta.url)), '../public/icons');
const STAGE = '#0b0a0a'; // --color-stage-0
const GOLD = '#f6d28a'; // --color-accent-gold
const GOLD_DEEP = '#d9b46a'; // --color-accent-gold-deep

/** tile = tile edge as a share of the canvas; maskable keeps it inside the 80% safe zone. */
const svg = (size, tile, rounded) => {
  const t = size * tile;
  const o = (size - t) / 2;
  const bg = rounded ? `<rect width="${size}" height="${size}" rx="${size * 0.22}" fill="${STAGE}"/>` : `<rect width="${size}" height="${size}" fill="${STAGE}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${GOLD}"/><stop offset="1" stop-color="${GOLD_DEEP}"/></linearGradient></defs>
${bg}<rect x="${o}" y="${o}" width="${t}" height="${t}" rx="${t * 0.25}" fill="url(#g)"/></svg>`;
};

const jobs = [
  ['icon-192.png', 192, 0.5, true],
  ['icon-512.png', 512, 0.5, true],
  ['icon-maskable-512.png', 512, 0.44, false], // full-bleed stage; tile inside the safe zone
  ['apple-touch-icon.png', 180, 0.5, false], // iOS rounds the corners itself
  ['favicon-32.png', 32, 0.7, true],
];

mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
for (const [name, size, tile, rounded] of jobs) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>html,body{margin:0;background:transparent}</style>${svg(size, tile, rounded)}`);
  await page.screenshot({ path: resolve(out, name), omitBackground: true });
  await page.close();
}
await browser.close();
console.log(`wrote ${jobs.length} icons to ${out}`);
