import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { ALL_OPENINGS } from '../../src/data/openings';
import { expandLine } from '../../src/data/expand';
import type { Ply } from '../../src/data/types';
import { loadEco, type EcoRow } from '../fixtures/eco/load';

const eco = loadEco();
const IDEA_RE = /^[^.!?]+[.!?]$/;

function assertLegal(plies: Ply[], label: string) {
  const g = new Chess();
  plies.forEach((p, i) => {
    expect(() => g.move(p.san), `${label} ply ${i} ${p.san}`).not.toThrow();
  });
}

function assertIdeas(plies: Ply[], label: string) {
  plies.forEach((p, i) => {
    expect(p.idea, `${label} ply ${i}`).toMatch(IDEA_RE);
    expect(p.idea.length, `${label} ply ${i} length`).toBeLessThanOrEqual(140);
  });
}

/** Position part of a FEN (halfmove and fullmove counters stripped). */
function positionKey(sans: string[]): string | null {
  const g = new Chess();
  try {
    for (const s of sans) g.move(s);
  } catch {
    return null;
  }
  return g.fen().split(' ').slice(0, 4).join(' ');
}

/** 'prefix' if the row's moves start the main line, 'position' if they reach the same position, else null. */
function rowMatches(r: EcoRow, main: string[]): 'prefix' | 'position' | null {
  if (r.san.length > main.length) return null;
  if (r.san.every((s, i) => s === main[i])) return 'prefix';
  const key = positionKey(r.san);
  return key !== null && key === positionKey(main.slice(0, r.san.length)) ? 'position' : null;
}

describe('ECO row matching', () => {
  it('matches the Caro-Kann Classical row by position, not by prefix (3.Nd2 vs 3.Nc3)', () => {
    const o = ALL_OPENINGS.find((x) => x.id === 'caro-kann');
    expect(o).toBeDefined();
    const main = o!.main.moves.map((p) => p.san);
    const rows = eco.filter((r) => r.name === o!.lichessName && r.eco === o!.eco);
    expect(rows.length).toBeGreaterThan(0);
    const kinds = rows.map((r) => rowMatches(r, main));
    expect(kinds).not.toContain('prefix');
    expect(kinds).toContain('position');
  });

  it('rejects a row that reaches a different position', () => {
    const main = ['e4', 'c6', 'd4', 'd5', 'Nc3', 'dxe4'];
    expect(rowMatches({ eco: 'X', name: 'x', san: ['e4', 'c6', 'd4', 'd5', 'e5'] }, main)).toBeNull();
  });
});

describe('opening data', () => {
  it('has at least one opening and unique ids', () => {
    expect(ALL_OPENINGS.length).toBeGreaterThan(0);
    const ids = ALL_OPENINGS.map((o) => o.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  describe.each(ALL_OPENINGS.map((o) => [o.id, o] as const))('%s', (_id, o) => {
    it('main line is 20-24 plies, branchPly 0', () => {
      expect(o.main.branchPly).toBe(0);
      expect(o.main.moves.length).toBeGreaterThanOrEqual(20);
      expect(o.main.moves.length).toBeLessThanOrEqual(24);
    });

    it('has 2-3 sidelines, exactly one deviation', () => {
      expect(o.sidelines.length).toBeGreaterThanOrEqual(2);
      expect(o.sidelines.length).toBeLessThanOrEqual(3);
      expect(o.sidelines.filter((s) => s.deviation === true).length).toBe(1);
      for (const s of o.sidelines) {
        const [lo, hi] = s.deviation ? [10, 12] : [4, 12];
        expect(s.moves.length, `${s.id} plies`).toBeGreaterThanOrEqual(lo);
        expect(s.moves.length, `${s.id} plies`).toBeLessThanOrEqual(hi);
      }
    });

    it('line and trap ids are unique within the opening', () => {
      const ids = [o.main.id, ...o.sidelines.map((s) => s.id), ...o.traps.map((t) => t.id)];
      expect(new Set(ids).size).toBe(ids.length);
    });

    it('every line is legal and has valid ideas', () => {
      for (const l of [o.main, ...o.sidelines]) {
        expect(l.branchPly).toBeLessThanOrEqual(o.main.moves.length);
        expect(l.moves.length).toBeGreaterThan(0);
        assertLegal(expandLine(o, l.id), `${o.id}/${l.id}`);
        assertIdeas(l.moves, `${o.id}/${l.id}`);
      }
    });

    it('every trap is legal, has valid ideas and a valid punchline', () => {
      for (const t of o.traps) {
        assertLegal(t.moves, `${o.id}/${t.id}`);
        assertIdeas(t.moves, `${o.id}/${t.id}`);
        expect(t.punchlinePly).toBeGreaterThanOrEqual(0);
        expect(t.punchlinePly).toBeLessThan(t.moves.length);
        expect(t.caption.length).toBeGreaterThan(0);
      }
    });

    it('has 3-5 plans and a summary', () => {
      expect(o.plans.length).toBeGreaterThanOrEqual(3);
      expect(o.plans.length).toBeLessThanOrEqual(5);
      expect(o.summary.length).toBeGreaterThan(0);
    });

    it('matches a Lichess ECO row by prefix or by transposition', () => {
      const main = o.main.moves.map((p) => p.san);
      const hit = eco.some(
        (r) => r.name === o.lichessName && r.eco === o.eco && rowMatches(r, main) !== null,
      );
      expect(hit, `${o.lichessName} (${o.eco})`).toBe(true);
    });
  });

  const EXPECTED_IDS = [
    'accelerated-london', 'italian', 'evans', 'ruy-lopez', 'halloween', 'bertin',
    'latvian', 'caro-kann', 'najdorf', 'albin', 'kings-indian',
  ];

  it('contains exactly the 11 expected openings', () => {
    const ids = ALL_OPENINGS.map((o) => o.id).sort();
    expect(ids).toEqual([...EXPECTED_IDS].sort());
  });

  it('has 6 white and 5 black openings', () => {
    expect(ALL_OPENINGS.filter((o) => o.side === 'white').length).toBe(6);
    expect(ALL_OPENINGS.filter((o) => o.side === 'black').length).toBe(5);
  });

  it('flags honesty and advanced openings', () => {
    const by = (id: string) => ALL_OPENINGS.find((o) => o.id === id);
    for (const id of ['halloween', 'latvian']) {
      expect(by(id)?.honesty, id).toBeTruthy();
    }
    expect(by('najdorf')?.advanced).toBe(true);
  });
});
