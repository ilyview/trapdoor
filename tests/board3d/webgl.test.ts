import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PIECE_CODES, loadPieces } from '../../src/board3d/pieces';
import { canUseWebGL, NO_WEBGL_NOTE } from '../../src/board3d/webgl';
import { mount } from '../../src/screens/drill';
import { makeCtx } from '../helpers/ctx';

const colours = { white: new THREE.Color(1, 1, 1), black: new THREE.Color(0.1, 0.1, 0.1) };

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('canUseWebGL', () => {
  it('is false when getContext returns null', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    expect(canUseWebGL()).toBe(false);
  });

  it('is false with WebGL 1 only (three needs WebGL 2)', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(((kind: string) =>
      kind === 'webgl2' ? null : ({ getExtension: () => null } as unknown as RenderingContext)) as typeof HTMLCanvasElement.prototype.getContext);
    expect(canUseWebGL()).toBe(false);
  });

  it('is false when getContext throws', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(canUseWebGL()).toBe(false);
  });

  it('is true when a WebGL context comes back, and hands it straight back', () => {
    const loseContext = vi.fn();
    const gl = { getExtension: (n: string) => (n === 'WEBGL_lose_context' ? { loseContext } : null) };
    const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(gl as unknown as RenderingContext);
    expect(canUseWebGL()).toBe(true);
    expect(spy).toHaveBeenCalledWith('webgl2');
    expect(loseContext).toHaveBeenCalled();
  });

  it('without WebGL, Drill disables the 3D option and says why', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const el = document.createElement('div');
    document.body.append(el);
    const un = mount(el, { openingId: 'italian' }, makeCtx());
    const [b2, b3] = el.querySelectorAll<HTMLButtonElement>('.drill__seg-btn');
    expect(b2.getAttribute('aria-pressed')).toBe('true');
    expect(b3.disabled).toBe(true);
    const note = el.querySelector<HTMLElement>('.drill__view-note')!;
    expect(note.hidden).toBe(false);
    expect(note.textContent).toBe('3D needs WebGL — 2D board is active');
    expect(NO_WEBGL_NOTE).toBe('3D needs WebGL — 2D board is active');
    expect(el.textContent).not.toContain('3D arrives with the Gambit Room');
    un();
  });
});

describe('piece loading', () => {
  it('falls back to lathe pieces when the GLB load rejects, without throwing', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const set = await loadPieces({ colours, load: () => Promise.reject(new Error('404')) });
    expect(set.source).toBe('lathe');
    const materials = new Set<THREE.Material>();
    for (const code of PIECE_CODES) {
      const piece = set.create(code);
      const box = new THREE.Box3().setFromObject(piece);
      // Stands on the board, centred on its square, and fits inside it.
      expect(box.min.y).toBeCloseTo(0, 3);
      expect(box.max.y).toBeGreaterThan(0.04);
      expect(box.max.y).toBeLessThan(0.1);
      expect(Math.max(box.max.x - box.min.x, box.max.z - box.min.z)).toBeLessThan(0.05788);
      piece.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) materials.add((o as THREE.Mesh).material as THREE.Material);
      });
      expect(set.height(code)).toBeGreaterThan(0.04);
      expect(set.radius(code)).toBeGreaterThan(0.01);
    }
    // One material per colour, shared by every piece.
    expect(materials.size).toBe(2);
    expect(() => set.dispose()).not.toThrow();
  });

  it('falls back when the GLB lacks a piece node', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const scene = new THREE.Group();
    scene.add(Object.assign(new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.05, 0.03)), { name: 'wK' }));
    const set = await loadPieces({ colours, load: async () => scene });
    expect(set.source).toBe('lathe');
  });

  it('uses the GLB nodes, each piece sharing its prototype geometry and material', async () => {
    const scene = new THREE.Group();
    const white = new THREE.MeshStandardMaterial();
    const black = new THREE.MeshStandardMaterial();
    const geo = new THREE.CylinderGeometry(0.015, 0.018, 0.05).translate(0, 0.025, 0);
    for (const code of PIECE_CODES) scene.add(Object.assign(new THREE.Mesh(geo, code[0] === 'w' ? white : black), { name: code }));
    const set = await loadPieces({ colours, load: async () => scene });
    expect(set.source).toBe('glb');
    const a = set.create('wP').children[0] as THREE.Mesh;
    const b = set.create('wP').children[0] as THREE.Mesh;
    expect(a).not.toBe(b);
    expect(a.geometry).toBe(b.geometry);
    expect(a.material).toBe(white);
    expect(set.height('wP')).toBeCloseTo(0.05, 3);
    expect(set.radius('wP')).toBeCloseTo(0.018, 3);
  });
});
