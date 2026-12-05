import { describe, expect, it } from 'vitest';
import { ALL_OPENINGS } from '../../src/data/openings';
import { expandLine } from '../../src/data/expand';
import type { Opening, Ply } from '../../src/data/types';
import { expectedSan, hintSquare, pickLine, startDrill, submit } from '../../src/drill/engine';
import { cardId, newCard, type Card } from '../../src/srs/schedule';

const P = (...sans: string[]): Ply[] => sans.map((san) => ({ san, idea: '' }));
const NOW = 1_700_000_000_000;

describe('startDrill', () => {
  it('white starts at index 0', () => {
    const s = startDrill(P('e4', 'e5', 'Nf3'), 'white');
    expect(s).toMatchObject({ index: 0, misses: 0, worstGrade: 2, done: false });
  });
  it('black has white first move already played', () => {
    const s = startDrill(P('e4', 'e5', 'Nf3', 'Nc6'), 'black');
    expect(s.index).toBe(1);
    expect(expectedSan(s)).toBe('e5');
  });
  it('empty or playerless lines are done', () => {
    expect(startDrill([], 'white').done).toBe(true);
    expect(startDrill(P('e4'), 'black').done).toBe(true);
  });
});

describe('submit', () => {
  it('correct move advances and returns the opponent reply', () => {
    const s = startDrill(P('e4', 'e5', 'Nf3', 'Nc6'), 'white');
    const r = submit(s, 'e4');
    expect(r.result).toBe('correct');
    expect(r.opponentReply).toBe('e5');
    expect(r.played).toBe('e4');
    expect(r.state.index).toBe(2);
    expect(r.state.worstGrade).toBe(2);
  });

  it('first wrong gives hint, second reveals and applies expected move', () => {
    const s = startDrill(P('e4', 'e5', 'Nf3', 'Nc6'), 'white');
    const h = submit(s, 'd4');
    expect(h.result).toBe('hint');
    expect(h.state.worstGrade).toBe(1);
    expect(h.state.index).toBe(0);
    expect(h.played).toBe('');
    const r = submit(h.state, 'a3');
    expect(r.result).toBe('reveal');
    expect(r.state.worstGrade).toBe(0);
    expect(r.state.index).toBe(2);
    expect(r.played).toBe('e4');
    expect(r.opponentReply).toBe('e5');
    expect(r.state.misses).toBe(0);
  });

  it('illegal moves count as wrong, never throw', () => {
    const s = startDrill(P('e4', 'e5'), 'white');
    expect(submit(s, 'Qh7').result).toBe('hint');
    expect(submit(s, { from: 'e2', to: 'e6' }).result).toBe('hint');
    expect(submit(s, 'garbage!!').result).toBe('hint');
  });

  it('accepts from/to objects and check-suffix differences', () => {
    const s = startDrill(P('e4', 'd5', 'exd5'), 'white');
    const s2 = submit(s, { from: 'e2', to: 'e4' }).state;
    expect(submit(s2, { from: 'e4', to: 'd5' }).result).toBe('correct');
    const t = startDrill(P('e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6', 'Qxf7#'), 'white');
    let st = t;
    for (const san of ['e4', 'Bc4', 'Qh5']) st = submit(st, san).state;
    expect(submit(st, 'Qxf7').result).toBe('correct');
  });

  it('worstGrade keeps the minimum and misses reset on advance', () => {
    let s = startDrill(P('e4', 'e5', 'Nf3', 'Nc6'), 'white');
    s = submit(s, 'a3').state;
    s = submit(s, 'e4').state;
    expect(s.misses).toBe(0);
    expect(s.worstGrade).toBe(1);
    expect(submit(s, 'Nf3').state.worstGrade).toBe(1);
  });

  it('is done after the last ply, including a trailing opponent ply', () => {
    const w = submit(startDrill(P('e4', 'e5', 'Nf3'), 'white'), 'e4');
    expect(w.state.done).toBe(false);
    const w2 = submit(w.state, 'Nf3');
    expect(w2.state.done).toBe(true);
    const b = startDrill(P('e4', 'e5', 'Nf3'), 'black');
    const r = submit(b, 'e5');
    expect(r.opponentReply).toBe('Nf3');
    expect(r.state.done).toBe(true);
  });

  it('underpromotion: knight matches fxg1=N+, queen does not (Albin Lasker trap)', () => {
    const lasker = ALL_OPENINGS.find((o) => o.id === 'albin')!.traps.find((t) => t.id === 'lasker')!;
    const plies = lasker.moves;
    let s = startDrill(plies, 'black');
    while (s.index < 13) {
      const san = plies[s.index].san;
      s = submit(s, san).state;
    }
    expect(expectedSan(s)).toBe('fxg1=N+');
    expect(submit(s, { from: 'f2', to: 'g1', promotion: 'q' }).result).toBe('hint');
    const ok = submit(s, { from: 'f2', to: 'g1', promotion: 'n' });
    expect(ok.result).toBe('correct');
    expect(ok.played).toBe('fxg1=N+');
  });
});

describe('hintSquare / expectedSan', () => {
  it('gives the from-square of the expected move', () => {
    const s = startDrill(P('e4', 'e5', 'Nf3'), 'white');
    expect(hintSquare(s)).toBe('e2');
    const s2 = submit(s, 'e4').state;
    expect(hintSquare(s2)).toBe('g1');
    expect(expectedSan(s2)).toBe('Nf3');
  });
  it('returns null expectedSan when done', () => {
    expect(expectedSan(startDrill([], 'white'))).toBeNull();
  });
});

describe('pickLine', () => {
  const o: Opening = ALL_OPENINGS.find((x) => x.sidelines.length >= 2)!;
  const ids = [o.main.id, ...o.sidelines.map((l) => l.id)];
  const card = (lineId: string, over: Partial<Card>): Card => ({
    ...newCard(cardId(o.id, lineId), NOW),
    ...over,
  });

  it('picks the most overdue due card', () => {
    const cards = {
      [cardId(o.id, ids[0])]: card(ids[0], { due: NOW - 10 }),
      [cardId(o.id, ids[1])]: card(ids[1], { due: NOW - 1000 }),
    };
    expect(pickLine(o, cards, NOW)).toBe(ids[1]);
  });

  it('with nothing started, picks main; then the first line without a card', () => {
    expect(pickLine(o, {}, NOW)).toBe(ids[0]);
    const cards = { [cardId(o.id, ids[0])]: card(ids[0], { due: NOW + 1000, reps: 3 }) };
    expect(pickLine(o, cards, NOW)).toBe(ids[1]);
  });

  it('when all have cards and none due, picks the one that comes due soonest (reps do not matter)', () => {
    const cards: Record<string, Card> = {};
    ids.forEach((id, i) => {
      cards[cardId(o.id, id)] = card(id, { due: NOW + 1000 * (ids.length - i), reps: 2 });
    });
    cards[cardId(o.id, ids[0])] = card(ids[0], { due: NOW + 99999, reps: 1 });
    expect(pickLine(o, cards, NOW)).toBe(ids[ids.length - 1]);
    cards[cardId(o.id, ids[0])] = card(ids[0], { due: NOW + 1, reps: 9 });
    expect(pickLine(o, cards, NOW)).toBe(ids[0]);
  });

  it('prefers a due line over an unlearned one, and an unlearned one over a resting one', () => {
    const cards: Record<string, Card> = {
      [cardId(o.id, ids[0])]: card(ids[0], { due: NOW + 1000, reps: 1 }),
      [cardId(o.id, ids[2])]: card(ids[2], { due: NOW - 1, reps: 4 }),
    };
    expect(pickLine(o, cards, NOW)).toBe(ids[2]);
    cards[cardId(o.id, ids[2])] = card(ids[2], { due: NOW + 5, reps: 4 });
    expect(pickLine(o, cards, NOW)).toBe(ids[1]);
  });

  it('always returns a line that expands', () => {
    for (const op of ALL_OPENINGS) expect(() => expandLine(op, pickLine(op, {}, NOW))).not.toThrow();
  });
});
