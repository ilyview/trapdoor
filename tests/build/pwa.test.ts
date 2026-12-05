// @vitest-environment node
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/** The build must emit a service worker that precaches the app shell, 3D chunk and models, plus a manifest. */

const root = resolve(__dirname, '../..');
let outDir = '';
let sw = '';
let precached: string[] = [];

beforeAll(async () => {
  outDir = mkdtempSync(join(tmpdir(), 'trapdoor-pwa-'));
  await build({
    root,
    configFile: resolve(root, 'vite.config.ts'),
    logLevel: 'silent',
    build: { outDir, emptyOutDir: true },
  });
  sw = readFileSync(join(outDir, 'sw.js'), 'utf8');
  precached = [...sw.matchAll(/["']?url["']?:\s*["']([^"']+)["']/g)].map((m) => m[1]);
}, 180_000);

afterAll(() => {
  if (outDir) rmSync(outDir, { recursive: true, force: true });
});

describe('pwa build', () => {
  it('emits a service worker that precaches the shell, the pieces, the models and the three chunk', () => {
    expect(existsSync(join(outDir, 'sw.js'))).toBe(true);
    expect(precached).toContain('index.html');
    expect(precached).toContain('models/pieces.glb');
    expect(precached.some((u) => /^pieces\/.+\.svg$/.test(u))).toBe(true);
    expect(precached.some((u) => /^assets\/three\.module-.+\.js$/.test(u))).toBe(true);
    expect(precached.some((u) => u.endsWith('.css'))).toBe(true);
    expect(precached.some((u) => u.endsWith('.woff2'))).toBe(true);
    expect(sw).toMatch(/skipWaiting/);
    expect(sw).toMatch(/clientsClaim|\.claim\(\)/);
    // navigateFallback: a NavigationRoute served from the precached index.html
    expect(sw).toMatch(/NavigationRoute/);
    expect(sw).toMatch(/createHandlerBoundToURL\(["']index\.html["']\)/);
  });

  it('ships the cheat sheets and share image without precaching them, and lets PDF navigations through', () => {
    expect(existsSync(join(outDir, 'print/cheatsheets/italian.pdf'))).toBe(true);
    expect(existsSync(join(outDir, 'og.png'))).toBe(true);
    expect(precached.filter((u) => u.endsWith('.pdf') || u.startsWith('print/'))).toEqual([]);
    expect(precached).not.toContain('og.png');
    expect(precached).toContain('icons/icon-192.png');
    // The NavigationRoute's denylist keeps "open the PDF in a new tab" from getting the app shell.
    expect(sw).toMatch(/denylist:\s*\[[^\]]*print/);
  });

  it('emits a manifest with the name, 192 and 512 icons and standalone display', () => {
    const m = JSON.parse(readFileSync(join(outDir, 'manifest.webmanifest'), 'utf8'));
    expect(m.name).toBe('Trapdoor');
    expect(m.display).toBe('standalone');
    expect(m.start_url).toBe('./');
    const sizes = m.icons.map((i: { sizes: string }) => i.sizes);
    expect(sizes).toContain('192x192');
    expect(sizes).toContain('512x512');
    for (const i of m.icons) expect(existsSync(join(outDir, i.src))).toBe(true);
    expect(m.icons.some((i: { purpose: string }) => i.purpose === 'maskable')).toBe(true);
  });
});
