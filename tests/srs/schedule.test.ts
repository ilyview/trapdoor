import { describe, expect, it } from 'vitest';
import { ALL_OPENINGS } from '../../src/data/openings';
import { cardId, dueCards, newCard, progress, review, type Card } from '../../src/srs/schedule';

const NOW = 1_700_000_000_000;
const DAY = 86_400_000;
const MIN = 60_000;

describe('cardId', () => {
  it('joins opening and line ids', () => {
    expect(cardId('italian', 'main')).toBe('italian/main');
  });
});

describe('review', () => {
  it('grade 0 is due within 10 minutes and counts a lapse', () => {
    const c = review(newCard('a/b', NOW), 0, NOW);
    expect(c.due - NOW).toBeLessThanOrEqual(10 * MIN);
    expect(c.due).toBeGreaterThan(NOW);
    expect(c.lapses).toBe(1);
    expect(c.reps).toBe(0);
    expect(c.intervalDays).toBe(0);
  });

  it('grade 1 gives a smaller interval than grade 2 on an established card', () => {
    let c = newCard('a/b', NOW);
    c = review(c, 2, NOW);
    c = review(c, 2, NOW);
    expect(review(c, 1, NOW).intervalDays).toBeLessThan(review(c, 2, NOW).intervalDays);
  });

  it('three clean reviews in a row reach at least 6 days', () => {
    let c = newCard('a/b', NOW);
    for (let i = 0; i < 3; i++) c = review(c, 2, NOW);
    expect(c.intervalDays).toBeGreaterThanOrEqual(6);
    expect(c.due).toBe(NOW + c.intervalDays * DAY);
  });

  it('first two clean reviews are 1 and 3 days', () => {
    const c1 = review(newCard('a/b', NOW), 2, NOW);
    expect(c1.intervalDays).toBe(1);
    expect(review(c1, 2, NOW).intervalDays).toBe(3);
  });

  it('ease never drops below 1.3', () => {
    let c = newCard('a/b', NOW);
    for (let i = 0; i < 30; i++) c = review(c, 0, NOW);
    expect(c.ease).toBe(1.3);
  });

  it('ease is capped at 3.0', () => {
    let c = newCard('a/b', NOW);
    for (let i = 0; i < 30; i++) c = review(c, 2, NOW);
    expect(c.ease).toBe(3);
  });

  it('does not mutate the input card', () => {
    const c = newCard('a/b', NOW);
    review(c, 0, NOW);
    expect(c).toEqual(newCard('a/b', NOW));
  });
});

describe('dueCards', () => {
  const mk = (id: string, due: number): Card => ({ ...newCard(id, NOW), due });

  it('returns due cards, most overdue first', () => {
    const cards = [mk('italian/main', NOW - 1), mk('evans/main', NOW - 5000), mk('albin/main', NOW + 1)];
    const ids = dueCards(cards, NOW, { includeAdvanced: false }).map((c) => c.id);
    expect(ids).toEqual(['evans/main', 'italian/main']);
  });

  it('includes cards due exactly now', () => {
    expect(dueCards([mk('italian/main', NOW)], NOW, { includeAdvanced: false })).toHaveLength(1);
  });

  it('excludes advanced openings unless includeAdvanced', () => {
    const adv = ALL_OPENINGS.find((o) => o.advanced)!;
    const cards = [mk(`${adv.id}/main`, NOW - 1), mk('italian/main', NOW - 1)];
    expect(dueCards(cards, NOW, { includeAdvanced: false }).map((c) => c.id)).toEqual(['italian/main']);
    expect(dueCards(cards, NOW, { includeAdvanced: true })).toHaveLength(2);
  });

  it('skips cards whose opening or line no longer exists', () => {
    const cards = [mk('italian/main', NOW - 1), mk('gone/main', NOW - 1), mk('italian/gone-line', NOW - 1)];
    expect(dueCards(cards, NOW, { includeAdvanced: true }).map((c) => c.id)).toEqual(['italian/main']);
  });
});

describe('progress', () => {
  const o = ALL_OPENINGS.find((x) => x.sidelines.length >= 2)!;

  it('counts total as main plus sidelines', () => {
    expect(progress(o, {}, NOW)).toEqual({ learned: 0, due: 0, mastered: 0, total: 1 + o.sidelines.length });
  });

  it('counts learned, due and mastered (interval >= 21 days)', () => {
    const mainId = cardId(o.id, o.main.id);
    const sideId = cardId(o.id, o.sidelines[0].id);
    const cards: Record<string, Card> = {
      [mainId]: { ...newCard(mainId, NOW), intervalDays: 21, due: NOW + 21 * DAY, reps: 5 },
      [sideId]: { ...newCard(sideId, NOW), intervalDays: 1, due: NOW - 1, reps: 1 },
    };
    expect(progress(o, cards, NOW)).toMatchObject({ learned: 2, due: 1, mastered: 1 });
  });

  it('ignores cards for other openings', () => {
    const cards = { 'zzz/main': newCard('zzz/main', NOW) };
    expect(progress(o, cards, NOW).learned).toBe(0);
  });
});
