// Resizes the Canva brand masters in design/brand/ into the shipped icons and share image,
// with Playwright's chromium (a canvas does the crop, scale and rounded tile; no image tools needed).
//   design/brand/icon-master.png (1080², Canva) -> public/icons/*.png + public/favicon.ico
//   design/brand/og-master.png   (1200×630, Canva) -> public/og.png
// Usage: node scripts/gen-icons.mjs
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const brand = resolve(root, 'design/brand');
const out = resolve(root, 'public/icons');
const STAGE = '#0b0a0a'; // --color-stage-0

// The art's bounding box inside icon-master.png (measured once: the gold knight and trapdoor).
const ART = { x: 240, y: 230, w: 597, h: 591 };

/**
 * name, size, art = the art's width as a share of the canvas, rounded = transparent corners
 * around a rounded stage tile. The maskable icon keeps the art inside the inner 80% safe
 * circle (half-diagonal of a 0.55 box is 0.39 of the edge, under the 0.40 radius).
 */
const jobs = [
  ['icon-512.png', 512, 0.66, true],
  ['icon-192.png', 192, 0.68, true],
  ['icon-maskable-512.png', 512, 0.55, false],
  ['apple-touch-icon.png', 180, 0.68, false], // iOS rounds the corners itself
  ['favicon-32.png', 32, 0.86, true],
  ['favicon-16.png', 16, 0.9, true], // only packed into favicon.ico
];

const master = `data:image/png;base64,${readFileSync(resolve(brand, 'icon-master.png')).toString('base64')}`;

mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent('<html><body></body></html>');
const pngs = {};
for (const [name, size, art, rounded] of jobs) {
  const dataUrl = await page.evaluate(
    async ({ master, size, art, rounded, ART, STAGE }) => {
      const img = new Image();
      img.src = master;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = c.height = size;
      const g = c.getContext('2d');
      g.imageSmoothingQuality = 'high';
      g.fillStyle = STAGE;
      if (rounded) {
        g.beginPath();
        g.roundRect(0, 0, size, size, size * 0.22);
        g.fill();
        g.clip();
      } else {
        g.fillRect(0, 0, size, size);
      }
      // Scale so the art spans `art` of the edge, centred on the art's own box. 'lighten'
      // lifts the master's black (5,4,5) to the stage colour and leaves the gold alone.
      const k = (size * art) / Math.max(ART.w, ART.h);
      const cx = ART.x + ART.w / 2;
      const cy = ART.y + ART.h / 2;
      g.globalCompositeOperation = 'lighten';
      // Big downscales in one step alias; halve in steps first.
      let src = img;
      let sw = img.width;
      while (sw * k < sw / 2 && sw / 2 > size) {
        const t = document.createElement('canvas');
        t.width = t.height = Math.round(sw / 2);
        t.getContext('2d').drawImage(src, 0, 0, t.width, t.height);
        src = t;
        sw = t.width;
      }
      // The stepped source is a scaled copy of the master, so the target rectangle is the same.
      g.drawImage(src, size / 2 - cx * k, size / 2 - cy * k, img.width * k, img.height * k);
      return c.toDataURL('image/png');
    },
    { master, size, art, rounded, ART, STAGE },
  );
  const buf = Buffer.from(dataUrl.split(',')[1], 'base64');
  pngs[name] = buf;
  if (name !== 'favicon-16.png') writeFileSync(resolve(out, name), buf);
}
await browser.close();

// favicon.ico: an ICO directory holding the 16 and 32 px PNGs (PNG-in-ICO, read by every current browser).
const entries = [
  [16, pngs['favicon-16.png']],
  [32, pngs['favicon-32.png']],
];
const header = Buffer.alloc(6 + 16 * entries.length);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2); // type: icon
header.writeUInt16LE(entries.length, 4);
let offset = header.length;
entries.forEach(([size, png], i) => {
  const e = 6 + 16 * i;
  header.writeUInt8(size, e);
  header.writeUInt8(size, e + 1);
  header.writeUInt16LE(1, e + 4); // colour planes
  header.writeUInt16LE(32, e + 6); // bits per pixel
  header.writeUInt32LE(png.length, e + 8);
  header.writeUInt32LE(offset, e + 12);
  offset += png.length;
});
writeFileSync(resolve(root, 'public/favicon.ico'), Buffer.concat([header, ...entries.map(([, p]) => p)]));

copyFileSync(resolve(brand, 'og-master.png'), resolve(root, 'public/og.png'));
console.log(`wrote ${jobs.length - 1} icons, favicon.ico and og.png`);
