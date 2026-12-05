import { beforeEach, describe, expect, it, vi } from 'vitest';
import { reloadOnceForStaleChunk, start3d } from '../../src/ui/lazy3d';

vi.mock('../../src/board3d/three-board', () => {
  throw new TypeError('Failed to fetch dynamically imported module');
});

function memory() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
}

describe('stale 3D chunk recovery', () => {
  beforeEach(() => sessionStorage.clear());

  it('reloads once while online, then never again', () => {
    const reload = vi.fn();
    const store = memory();
    expect(reloadOnceForStaleChunk(true, store, reload)).toBe(true);
    expect(reloadOnceForStaleChunk(true, store, reload)).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('does not reload offline', () => {
    const reload = vi.fn();
    expect(reloadOnceForStaleChunk(false, memory(), reload)).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });

  it('start3d: a failed import removes the slot, rejects, and arms the one-shot guard', async () => {
    const host = document.createElement('div');
    const { ready } = start3d(host, 'x');
    await expect(ready).rejects.toThrow();
    expect(host.children.length).toBe(0);
    if (navigator.onLine) expect(sessionStorage.getItem('trapdoor:3d-reload')).toBe('1');
  });
});
