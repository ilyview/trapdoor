import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isChunkLoadError, start3d } from '../../src/ui/lazy3d';

// The 3D module loads fine; what createThreeBoard does next is set per test.
const create = vi.fn<() => Promise<never>>();
vi.mock('../../src/board3d/three-board', () => ({ createThreeBoard: () => create() }));

describe('3D failures after the chunk loaded (M2)', () => {
  beforeEach(() => {
    sessionStorage.clear();
    create.mockReset();
  });

  it('a WebGL init failure rejects and removes the slot without arming the one-shot reload', async () => {
    expect(navigator.onLine).toBe(true); // the reload path would run online, so this is not vacuous
    create.mockRejectedValue(new Error('Error creating WebGL context.'));
    const host = document.createElement('div');
    const { ready } = start3d(host, 'x');
    expect(host.children.length).toBe(1);
    await expect(ready).rejects.toThrow('WebGL');
    expect(host.children.length).toBe(0);
    expect(sessionStorage.getItem('trapdoor:3d-reload')).toBeNull();
  });

  it('a chunk that fails to load while three.js starts still gets the one-shot reload', async () => {
    create.mockRejectedValue(new TypeError('Failed to fetch dynamically imported module: /assets/three-abc.js'));
    const host = document.createElement('div');
    await expect(start3d(host, 'x').ready).rejects.toThrow();
    expect(host.children.length).toBe(0);
    expect(sessionStorage.getItem('trapdoor:3d-reload')).toBe('1');
  });

  it('tells chunk-load errors from the rest', () => {
    expect(isChunkLoadError(new TypeError('Failed to fetch dynamically imported module: x.js'))).toBe(true);
    expect(isChunkLoadError(new TypeError('error loading dynamically imported module: x.js'))).toBe(true);
    expect(isChunkLoadError(new TypeError('Importing a module script failed.'))).toBe(true);
    expect(isChunkLoadError(new Error('Unable to preload CSS for /assets/x.css'))).toBe(true);
    expect(isChunkLoadError(new Error('Error creating WebGL context.'))).toBe(false);
    expect(isChunkLoadError(new Error('THREE.WebGLRenderer: A WebGL context could not be created.'))).toBe(false);
  });
});
