// @vitest-environment node
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { build, type Manifest, type Plugin } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * three.js must stay out of the first load: the app entry and everything it imports
 * statically (the 2D board, the Drill screen) carry none of it, and three arrives only
 * in chunks reached through a dynamic import(). Builds the app once, with a manifest.
 */

const root = resolve(__dirname, '../..');
let outDir = '';
let manifest: Manifest = {};
/** Chunk file -> the source modules rolled into it. */
const modules = new Map<string, string[]>();

const capture: Plugin = {
  name: 'capture-chunk-modules',
  generateBundle(_, bundle) {
    for (const item of Object.values(bundle)) if (item.type === 'chunk') modules.set(item.fileName, item.moduleIds);
  },
};

const isThree = (id: string) => /[\\/]node_modules[\\/]three[\\/]/.test(id);
const hasThree = (file: string) => (modules.get(file) ?? []).some(isThree);
const hasModule = (file: string, path: string) => (modules.get(file) ?? []).some((id) => id.replaceAll('\\', '/').endsWith(path));

/** The chunks loaded with `key` before any dynamic import runs: it and its static imports. */
function staticGraph(key: string, seen = new Set<string>()): Set<string> {
  if (seen.has(key)) return seen;
  seen.add(key);
  for (const k of manifest[key]?.imports ?? []) staticGraph(k, seen);
  return seen;
}

beforeAll(async () => {
  outDir = mkdtempSync(join(tmpdir(), 'trapdoor-chunks-'));
  await build({
    root,
    configFile: resolve(root, 'vite.config.ts'),
    logLevel: 'silent',
    plugins: [capture],
    build: { outDir, emptyOutDir: true, manifest: true },
  });
  manifest = JSON.parse(readFileSync(join(outDir, '.vite/manifest.json'), 'utf8')) as Manifest;
}, 180_000);

afterAll(() => {
  if (outDir) rmSync(outDir, { recursive: true, force: true });
});

describe('build chunks', () => {
  it('the entry, the svg-board and the Drill screen (static graph) carry no three.js', () => {
    const entryKey = Object.keys(manifest).find((k) => manifest[k].isEntry)!;
    expect(entryKey).toBeDefined();
    const graph = [...staticGraph(entryKey)].map((k) => manifest[k].file);
    expect(graph.length).toBeGreaterThan(0);
    // The 2D board and Drill load with the app, in this graph...
    expect(graph.some((f) => hasModule(f, 'src/board/svg-board.ts'))).toBe(true);
    expect(graph.some((f) => hasModule(f, 'src/screens/drill.ts'))).toBe(true);
    expect(graph.some((f) => hasModule(f, 'src/board3d/webgl.ts'))).toBe(true);
    // ...and none of it is three.js or the 3D board.
    for (const f of graph) {
      expect(hasThree(f), `${f} must not contain three.js`).toBe(false);
      expect(hasModule(f, 'src/board3d/three-board.ts'), `${f} must not contain the 3D board`).toBe(false);
    }
  });

  it('three.js lives in chunks behind a dynamic import', () => {
    const threeBoard = Object.keys(manifest).find((k) => k.endsWith('src/board3d/three-board.ts'));
    expect(threeBoard, 'three-board.ts is its own dynamic entry').toBeDefined();
    expect(manifest[threeBoard!].isDynamicEntry).toBe(true);
    const entryKey = Object.keys(manifest).find((k) => manifest[k].isEntry)!;
    expect(manifest[entryKey].dynamicImports ?? []).toContain(threeBoard);
    const initial = new Set([...staticGraph(entryKey)].map((k) => manifest[k].file));
    const withThree = [...modules.keys()].filter(hasThree);
    expect(withThree.length).toBeGreaterThan(0);
    for (const f of withThree) expect(initial.has(f), `${f} is loaded only on demand`).toBe(false);
    // Every chunk with three in it is a dynamic entry or a static import of one.
    const dynamicEntries = Object.keys(manifest).filter((k) => manifest[k].isDynamicEntry);
    const lazy = new Set(dynamicEntries.flatMap((k) => [...staticGraph(k)].map((key) => manifest[key].file)));
    for (const f of withThree) expect(lazy.has(f), `${f} is reached through import()`).toBe(true);
  });
});
