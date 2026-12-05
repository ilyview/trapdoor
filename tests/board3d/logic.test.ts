import { describe, expect, it } from 'vitest';
import {
  arcMs,
  cubicBezier,
  diffPlacement,
  HALF,
  parseCssColor,
  parseCubicBezier,
  presetPose,
  projectPoint,
  shotPoints,
  squareCentre,
  squareFromPoint,
  SQUARE,
} from '../../src/board3d/logic';

const ALL = [...'abcdefgh'].flatMap((f) => [1, 2, 3, 4, 5, 6, 7, 8].map((r) => `${f}${r}`));

describe('board geometry', () => {
  it('maps every square to its centre and back', () => {
    for (const sq of ALL) {
      const { x, z } = squareCentre(sq);
      expect(squareFromPoint(x, z)).toBe(sq);
      expect(squareFromPoint(x + SQUARE * 0.45, z - SQUARE * 0.45)).toBe(sq);
    }
  });

  it("puts a1 near-left from White's chair (+z), h8 far-right", () => {
    expect(squareCentre('a1').x).toBeLessThan(0);
    expect(squareCentre('a1').z).toBeGreaterThan(0);
    expect(squareCentre('h8').x).toBeGreaterThan(0);
    expect(squareCentre('h8').z).toBeLessThan(0);
  });

  it('has nothing off the board', () => {
    expect(squareFromPoint(HALF + 0.001, 0)).toBeNull();
    expect(squareFromPoint(0, -HALF - 0.001)).toBeNull();
  });
});

describe('diffPlacement', () => {
  const m = (o: Record<string, string>) => new Map(Object.entries(o));

  it('slides a moved piece', () => {
    const d = diffPlacement(m({ e2: 'wP', e7: 'bP' }), m({ e4: 'wP', e7: 'bP' }));
    expect(d).toEqual({ slides: [{ from: 'e2', to: 'e4', code: 'wP' }], removed: [], added: [] });
  });

  it('slides the capturer and removes the captured', () => {
    const d = diffPlacement(m({ e4: 'wP', d5: 'bP' }), m({ d5: 'wP' }));
    expect(d.slides).toEqual([{ from: 'e4', to: 'd5', code: 'wP' }]);
    expect(d.removed).toEqual([{ sq: 'd5', code: 'bP' }]);
    expect(d.added).toEqual([]);
  });

  it('castling slides king and rook', () => {
    const d = diffPlacement(m({ e1: 'wK', h1: 'wR' }), m({ g1: 'wK', f1: 'wR' }));
    expect(d.slides).toHaveLength(2);
    expect(d.removed).toEqual([]);
  });

  it('a promotion removes the pawn and adds the new piece', () => {
    const d = diffPlacement(m({ a7: 'wP' }), m({ a8: 'wQ' }));
    expect(d).toEqual({ slides: [], removed: [{ sq: 'a7', code: 'wP' }], added: [{ sq: 'a8', code: 'wQ' }] });
  });

  it('matches the nearest of two identical pieces', () => {
    const d = diffPlacement(m({ b1: 'wN', g1: 'wN' }), m({ b1: 'wN', f3: 'wN' }));
    expect(d.slides).toEqual([{ from: 'g1', to: 'f3', code: 'wN' }]);
  });
});

describe('motion', () => {
  it('move arcs last 220–320 ms', () => {
    expect(arcMs('e2', 'e3')).toBe(220);
    expect(arcMs('a1', 'h8')).toBe(320);
    for (const a of ALL) for (const b of ['a1', 'e4', 'h8', 'g1']) if (a !== b) {
      expect(arcMs(a, b)).toBeGreaterThanOrEqual(220);
      expect(arcMs(a, b)).toBeLessThanOrEqual(320);
    }
  });

  it('cubic-bezier easing runs 0 → 1, monotonic for the piece ease', () => {
    const e = cubicBezier(0.2, 0.8, 0.2, 1);
    expect(e(0)).toBe(0);
    expect(e(1)).toBe(1);
    let prev = 0;
    for (let i = 1; i <= 50; i++) {
      const v = e(i / 50);
      expect(v).toBeGreaterThanOrEqual(prev - 1e-9);
      prev = v;
    }
    expect(e(0.5)).toBeGreaterThan(0.8); // a strong ease-out
    expect(parseCubicBezier('cubic-bezier(0.2,0.8,0.2,1)')!(0.5)).toBeCloseTo(e(0.5), 6);
    expect(parseCubicBezier('ease')).toBeNull();
  });
});

describe('parseCssColor', () => {
  it('reads the token forms', () => {
    expect(parseCssColor('#a1978c')).toEqual({ r: 0xa1 / 255, g: 0x97 / 255, b: 0x8c / 255, a: 1 });
    expect(parseCssColor('#fff')).toEqual({ r: 1, g: 1, b: 1, a: 1 });
    expect(parseCssColor('rgba(255,230,170,0.3)')).toEqual({ r: 1, g: 230 / 255, b: 170 / 255, a: 0.3 });
    expect(parseCssColor('rgb(8 6 5 / 55%)')!.a).toBeCloseTo(0.55);
    expect(parseCssColor('')).toBeNull();
    expect(parseCssColor('tomato')).toBeNull();
  });
});

describe('camera presets', () => {
  const inFrame = (preset: 'overview' | 'follow' | 'punchline', side: 'white' | 'black', aspect: number, last: [string, string] | null) => {
    const pose = presetPose(preset, side, aspect, last);
    for (const p of shotPoints(preset, last)) {
      const v = projectPoint(pose, aspect, p);
      expect(v.depth).toBeGreaterThan(0);
      expect(Math.abs(v.x)).toBeLessThanOrEqual(1 + 1e-9);
      expect(Math.abs(v.y)).toBeLessThanOrEqual(1 + 1e-9);
    }
    return pose;
  };

  it('overview frames the whole board, pieces included, at any aspect', () => {
    for (const aspect of [0.6, 1, 8 / 7, 1.6]) for (const side of ['white', 'black'] as const) inFrame('overview', side, aspect, null);
  });

  it("overview sits on the player's side, above the board", () => {
    const w = presetPose('overview', 'white', 1, null);
    const b = presetPose('overview', 'black', 1, null);
    expect(w.position[2]).toBeGreaterThan(HALF);
    expect(b.position[2]).toBeLessThan(-HALF);
    expect(w.position[1]).toBeGreaterThan(0.2);
    expect(b.position[0]).toBeCloseTo(-w.position[0], 6);
  });

  it('follow comes closer, on the last move; punchline is lower still', () => {
    const last: [string, string] = ['f3', 'g5'];
    const over = presetPose('overview', 'white', 1, last);
    const follow = inFrame('follow', 'white', 1, last);
    const hero = inFrame('punchline', 'white', 1, last);
    const dist = (p: typeof over, sq: string) => {
      const c = squareCentre(sq);
      return Math.hypot(p.position[0] - c.x, p.position[1], p.position[2] - c.z);
    };
    expect(dist(follow, 'g5')).toBeLessThan(dist(over, 'g5'));
    expect(hero.position[1]).toBeLessThan(follow.position[1]);
    const t = squareCentre('g5');
    expect(Math.hypot(hero.target[0] - t.x, hero.target[2] - t.z)).toBeLessThan(SQUARE * 1.5);
  });

  it('without a last move, follow and punchline fall back to the overview', () => {
    expect(presetPose('punchline', 'white', 1, null)).toEqual(presetPose('overview', 'white', 1, null));
  });
});
