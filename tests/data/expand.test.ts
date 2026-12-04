import { describe, expect, it } from 'vitest';
import { expandLine, fenAfter } from '../../src/data/expand';
import type { Opening, Ply } from '../../src/data/types';

const p = (san: string): Ply => ({ san, idea: 'Test idea.' });
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const o: Opening = {
  id: 't', name: 'T', eco: 'C00', lichessName: 'T', side: 'white', summary: 's',
  main: { id: 'main', name: 'Main', branchPly: 0, moves: ['e4', 'e5', 'Nf3', 'Nc6'].map(p) },
  sidelines: [{ id: 'side', name: 'Side', branchPly: 3, moves: ['d6', 'd4'].map(p) }],
  traps: [], plans: [],
};

describe('expandLine', () => {
  it('returns main moves for the main line', () => {
    expect(expandLine(o, 'main').map((x) => x.san)).toEqual(['e4', 'e5', 'Nf3', 'Nc6']);
  });
  it('prefixes branchPly main plies for a sideline', () => {
    expect(expandLine(o, 'side').map((x) => x.san)).toEqual(['e4', 'e5', 'Nf3', 'd6', 'd4']);
  });
  it('throws on unknown line id', () => {
    expect(() => expandLine(o, 'nope')).toThrow();
  });
});

describe('fenAfter', () => {
  const plies = ['e4', 'e5'].map(p);
  it('n=0 gives the start position', () => {
    expect(fenAfter(plies, 0)).toBe(START);
  });
  it('plays the first n plies', () => {
    expect(fenAfter(plies, 1)).toBe('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1');
  });
  it('throws on illegal SAN', () => {
    expect(() => fenAfter([p('e5')], 1)).toThrow();
  });
});
