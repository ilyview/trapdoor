// Renders the A4 opening cheat sheets to PDF with Playwright's chromium (`npm run sheets`).
// The sheet text and diagrams come from the opening data through src/print/cheatsheet.ts
// (loaded with Vite's SSR loader, so it uses the same expansion helpers as the app);
// the layout is print/cheatsheet.html. Output: public/print/cheatsheets/<openingId>.pdf,
// served next to the app (Explore links to it) and kept out of the PWA precache.
//
// Usage: node scripts/render-cheatsheets.mjs [--preview <dir>] [--only <openingId>]
//   --preview writes a ~1240 px wide PNG of each sheet's page 1 into <dir> for review.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(root, 'public/print/cheatsheets');
const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : null;
};
const previewDir = flag('--preview');
const only = flag('--only');

// ---- load the model through Vite (TypeScript, same module graph as the app)
const vite = await createServer({
  root,
  configFile: false,
  logLevel: 'error',
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true, include: [] },
});
const { buildSheet, sheetHtml, piecesCredit } = await vite.ssrLoadModule('/src/print/cheatsheet.ts');
const { ALL_OPENINGS } = await vite.ssrLoadModule('/src/data/openings/index.ts');
await vite.close();

// ---- fonts, embedded from @fontsource and loaded from disk
const fontUrl = (pkg, file) => pathToFileURL(resolve(root, 'node_modules/@fontsource', pkg, 'files', file)).href;
const face = (family, pkg, weight) =>
  `@font-face{font-family:'${family}';font-style:normal;font-weight:${weight};font-display:block;` +
  `src:url("${fontUrl(pkg, `${pkg}-latin-${weight}-normal.woff2`)}") format('woff2');}`;
const fonts = [
  ...[400, 500, 600, 700].map((w) => face('Geist Sans', 'geist-sans', w)),
  ...[400, 500, 600].map((w) => face('Geist Mono', 'geist-mono', w)),
  // Chess figurines only (Geist has none): a system face that has them, picked locally.
  // Scaled up a little to sit with Geist's cap height; the bold cut for bold moves.
  `@font-face{font-family:'Trapdoor Figurine';font-weight:100 450;size-adjust:110%;unicode-range:U+2654-265F;` +
    `src:local('DejaVu Sans'),local('DejaVuSans'),local('Noto Sans Symbols 2'),local('Segoe UI Symbol'),local('Apple Symbols');}`,
  `@font-face{font-family:'Trapdoor Figurine';font-weight:451 900;size-adjust:106%;unicode-range:U+2654-265F;` +
    `src:local('DejaVu Sans Bold'),local('DejaVuSans-Bold'),local('Noto Sans Symbols 2'),local('Segoe UI Symbol'),local('Apple Symbols');}`,
].join('\n');

const template = readFileSync(resolve(root, 'print/cheatsheet.html'), 'utf8');
const credit = piecesCredit(readFileSync(resolve(root, 'CREDITS.md'), 'utf8'));
const piece = (code) => pathToFileURL(resolve(root, 'public/pieces', `${code}.svg`)).href;

mkdirSync(outDir, { recursive: true });
if (previewDir) mkdirSync(previewDir, { recursive: true });
const work = mkdtempSync(join(tmpdir(), 'trapdoor-sheets-'));

const A4 = { width: 794, height: 1123 }; // CSS px at 96 dpi (210 × 297 mm)
const browser = await chromium.launch();
const problems = [];
try {
  const page = await browser.newPage({ viewport: A4, deviceScaleFactor: 1240 / A4.width });
  await page.emulateMedia({ media: 'print' });
  for (const o of ALL_OPENINGS) {
    if (only && o.id !== only) continue;
    const sheet = buildSheet(o);
    const html = template
      .replace('/*@fonts*/', fonts)
      .replace('<title>Trapdoor cheat sheet</title>', `<title>${sheet.name} · Trapdoor cheat sheet</title>`)
      .replace('<!--@sheet-->', sheetHtml(sheet, { piece, credit }));
    const file = join(work, `${o.id}.html`);
    writeFileSync(file, html);
    await page.goto(pathToFileURL(file).href, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);

    // The notes box takes the room left above the footer; under 22 mm it is dropped.
    await page.evaluate(() => {
      const n = document.querySelector('.notes');
      if (n && n.getBoundingClientRect().height < 84) n.remove();
    });

    // Checks: the sheet fits its page, every diagram shows its punchline FEN, the figurine
    // face resolved (not a tofu fallback).
    const check = await page.evaluate(() => {
      const s = document.querySelector('.sheet');
      const foot = s.querySelector('.foot').getBoundingClientRect();
      const last = [...s.querySelectorAll('section')].at(-1).getBoundingClientRect();
      return {
        overflow: s.scrollHeight - s.clientHeight,
        gap: foot.top - last.bottom,
        fens: [...s.querySelectorAll('.dg')].map((d) => d.getAttribute('data-fen')),
        figurine: [...document.fonts].some((f) => f.family.includes('Figurine') && f.status === 'loaded'),
        geist: ['Geist Sans', 'Geist Mono'].every((n) =>
          [...document.fonts].some((f) => f.family.replace(/["']/g, '') === n && f.status === 'loaded'),
        ),
      };
    });
    if (check.overflow > 0) problems.push(`${o.id}: overflows the page by ${check.overflow}px`);
    if (check.gap < 0) problems.push(`${o.id}: the footer overlaps the content by ${-check.gap}px`);
    const want = sheet.traps.map((t) => t.fen);
    if (JSON.stringify(check.fens) !== JSON.stringify(want)) problems.push(`${o.id}: diagram FENs differ from the model`);
    if (!check.geist) problems.push(`${o.id}: Geist Sans / Geist Mono did not load from @fontsource`);
    if (!check.figurine) problems.push(`${o.id}: no local font with chess figurines (DejaVu Sans / Noto Sans Symbols 2)`);

    await page.pdf({ path: join(outDir, `${o.id}.pdf`), format: 'A4', printBackground: true, preferCSSPageSize: true });
    if (previewDir) await page.screenshot({ path: join(previewDir, `${o.id}.png`), fullPage: false });
    console.log(`${o.id}.pdf  (room left above the footer: ${Math.round(check.gap)}px)`);
  }
} finally {
  await browser.close();
  rmSync(work, { recursive: true, force: true });
}
if (problems.length) {
  console.error(`\n${problems.join('\n')}`);
  process.exit(1);
}
