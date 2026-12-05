import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ALL_OPENINGS } from '../../src/data/openings';
import {
  cardId,
  dueAfterDays,
  dueCards,
  isDue,
  newCard,
  progress,
  review,
  ROLLOVER_HOUR,
  studyDaysUntil,
  type Card,
} from '../../src/srs/schedule';

const NOW = 1_700_000_000_000;
const DAY = 86_400_000;
const MIN = 60_000;
const HOUR = 3_600_000;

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
    c = review(c, 2, c.due);
    expect(review(c, 1, c.due).intervalDays).toBeLessThan(review(c, 2, c.due).intervalDays);
  });

  it('three clean reviews, each when due, reach at least 6 days', () => {
    let c = newCard('a/b', NOW);
    for (let i = 0; i < 3; i++) c = review(c, 2, Math.max(NOW, c.due));
    expect(c.intervalDays).toBeGreaterThanOrEqual(6);
    expect(Number.isInteger(c.intervalDays)).toBe(true);
  });

  it('first two clean reviews are 1 and 3 days', () => {
    const c1 = review(newCard('a/b', NOW), 2, NOW);
    expect(c1.intervalDays).toBe(1);
    expect(review(c1, 2, c1.due).intervalDays).toBe(3);
  });

  it('ease never drops below 1.3', () => {
    let c = newCard('a/b', NOW);
    for (let i = 0; i < 30; i++) c = review(c, 0, NOW);
    expect(c.ease).toBe(1.3);
  });

  it('ease is capped at 3.0', () => {
    let c = newCard('a/b', NOW);
    for (let i = 0; i < 30; i++) c = review(c, 2, Math.max(NOW, c.due));
    expect(c.ease).toBe(3);
  });

  it('does not mutate the input card', () => {
    const c = newCard('a/b', NOW);
    review(c, 0, NOW);
    expect(c).toEqual(newCard('a/b', NOW));
  });
});

describe('review before the card is due (I1)', () => {
  const established = (): Card => {
    let c = review(newCard('a/b', NOW), 2, NOW);
    c = review(c, 2, c.due);
    return review(c, 2, c.due); // interval 8 days, reps 3
  };

  it('a clean early review keeps the interval and reps, and counts from now', () => {
    const c = established();
    const early = c.due - 3 * DAY;
    const r = review(c, 2, early);
    expect(r.intervalDays).toBe(c.intervalDays);
    expect(r.reps).toBe(c.reps);
    expect(r.ease).toBe(c.ease);
    expect(r.due).toBe(dueAfterDays(early, c.intervalDays));
  });

  it('cramming the same line many times never masters it', () => {
    let c = established();
    const start = c.due - 5 * DAY;
    for (let i = 0; i < 20; i++) c = review(c, 2, start + i * 60_000);
    expect(c.intervalDays).toBe(8);
    expect(progress(ALL_OPENINGS[0], { [cardId(ALL_OPENINGS[0].id, 'main')]: { ...c, id: cardId(ALL_OPENINGS[0].id, 'main') } }, start).mastered).toBe(0);
  });

  it('a hinted early review keeps the interval but costs ease', () => {
    const c = established();
    const r = review(c, 1, c.due - DAY);
    expect(r.intervalDays).toBe(c.intervalDays);
    expect(r.ease).toBeLessThan(c.ease);
  });

  it('a failed early review still resets', () => {
    const c = established();
    const r = review(c, 0, c.due - DAY);
    expect(r).toMatchObject({ intervalDays: 0, reps: 0, lapses: 1, due: c.due - DAY + 10 * MIN });
  });

  it('a clean run inside the 10-minute relearn step keeps that step', () => {
    const lapsed = review(established(), 0, NOW);
    const r = review(lapsed, 2, NOW + MIN);
    expect(r.due).toBe(lapsed.due);
    expect(r.intervalDays).toBe(0);
    // Once the step is up, a clean run starts the ladder again at 1 day.
    expect(review(lapsed, 2, lapsed.due).intervalDays).toBe(1);
  });
});

describe('local study days with a 04:00 rollover (I2)', () => {
  const prevTz = process.env.TZ;
  beforeAll(() => {
    process.env.TZ = 'Europe/Berlin';
  });
  afterAll(() => {
    if (prevTz === undefined) delete process.env.TZ;
    else process.env.TZ = prevTz;
  });
  /** Local wall-clock time in Europe/Berlin. */
  const at = (y: number, mo: number, d: number, hh: number, mm = 0) => new Date(y, mo - 1, d, hh, mm).getTime();
  const local = (t: number) => {
    const d = new Date(t);
    return [d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes()];
  };

  it('runs in a zone with DST (guards the DST tests below)', () => {
    expect(new Date(at(2026, 1, 15, 12)).getTimezoneOffset()).toBe(-60);
    expect(new Date(at(2026, 7, 15, 12)).getTimezoneOffset()).toBe(-120);
  });

  it('a line drilled at 21:00 is due at 19:30 the next evening', () => {
    const mon2100 = at(2026, 12, 7, 21, 0);
    const c = review(newCard('italian/main', mon2100), 2, mon2100);
    expect(c.intervalDays).toBe(1);
    expect(local(c.due)).toEqual([2026, 12, 8, ROLLOVER_HOUR, 0]);
    const tue1930 = at(2026, 12, 8, 19, 30);
    expect(isDue(c, tue1930)).toBe(true);
    expect(dueCards([c], tue1930, { includeAdvanced: false }).map((x) => x.id)).toEqual(['italian/main']);
  });

  it('a review at 23:50 is due by the next evening; one at 01:30 still counts as the evening before', () => {
    const late = review(newCard('a/b', 0), 2, at(2026, 12, 7, 23, 50));
    expect(local(late.due)).toEqual([2026, 12, 8, 4, 0]);
    const night = review(newCard('a/b', 0), 2, at(2026, 12, 8, 1, 30));
    expect(local(night.due)).toEqual([2026, 12, 8, 4, 0]);
  });

  it('every interval lands on 04:00 local time, whatever the time of the review', () => {
    let c = newCard('a/b', at(2026, 1, 5, 21, 17));
    let t = c.due;
    for (let i = 0; i < 6; i++) {
      c = review(c, 2, t);
      expect(local(c.due).slice(3)).toEqual([4, 0]);
      expect(studyDaysUntil(t, c.due)).toBe(c.intervalDays);
      t = c.due + 15.5 * HOUR; // the next evening session, 19:30
    }
  });

  it('crossing the spring DST change still lands on 04:00 of the intended day', () => {
    // Europe/Berlin springs forward on Sunday 29 March 2026 (02:00 → 03:00).
    const sat = at(2026, 3, 28, 21, 0);
    expect(local(dueAfterDays(sat, 1))).toEqual([2026, 3, 29, 4, 0]);
    expect(local(dueAfterDays(sat, 3))).toEqual([2026, 3, 31, 4, 0]);
    expect(dueAfterDays(sat, 1) - at(2026, 3, 28, 4, 0)).toBe(23 * HOUR);
    expect(studyDaysUntil(sat, dueAfterDays(sat, 3))).toBe(3);
  });

  it('crossing the autumn DST change still lands on 04:00 of the intended day', () => {
    // Europe/Berlin falls back on Sunday 25 October 2026 (03:00 → 02:00).
    const sat = at(2026, 10, 24, 21, 0);
    expect(local(dueAfterDays(sat, 1))).toEqual([2026, 10, 25, 4, 0]);
    expect(dueAfterDays(sat, 1) - at(2026, 10, 24, 4, 0)).toBe(25 * HOUR);
    expect(local(dueAfterDays(sat, 8))).toEqual([2026, 11, 1, 4, 0]);
    expect(studyDaysUntil(sat, dueAfterDays(sat, 8))).toBe(8);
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
