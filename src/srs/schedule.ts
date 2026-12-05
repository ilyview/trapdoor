import { ALL_OPENINGS } from '../data/openings';
import type { Opening } from '../data/types';

/** 0 = needed the answer, 1 = needed a hint, 2 = clean. */
export type Grade = 0 | 1 | 2;

export interface Card {
  id: string;
  ease: number;
  intervalDays: number;
  reps: number;
  lapses: number;
  /** ms since epoch */
  due: number;
}

const DAY_MS = 86_400_000;
const RELEARN_MS = 10 * 60_000;
const EASE_MIN = 1.3;
const EASE_MAX = 3.0;
const MASTERED_DAYS = 21;

/**
 * A study day starts at this local hour, not at midnight (as in Anki): a drill at 01:00
 * still belongs to the evening before, and a line due "tomorrow" is due from 04:00.
 */
export const ROLLOVER_HOUR = 4;

/** 04:00 local time on the study day that contains `t` (a time before 04:00 belongs to the day before). */
function studyDayStart(t: number): Date {
  const d = new Date(t);
  if (d.getHours() < ROLLOVER_HOUR) d.setDate(d.getDate() - 1);
  d.setHours(ROLLOVER_HOUR, 0, 0, 0);
  return d;
}

/**
 * When a line `days` study days after `now` comes due: 04:00 local time on that day.
 * Calendar arithmetic (setDate/setHours), so a DST change never shifts it off 04:00.
 * Every due date the app computes goes through here.
 */
export function dueAfterDays(now: number, days: number): number {
  const d = studyDayStart(now);
  d.setDate(d.getDate() + Math.round(days));
  d.setHours(ROLLOVER_HOUR, 0, 0, 0);
  return d.getTime();
}

/** Whole study days from `now`'s to `due`'s (0 = later today, 1 = tomorrow); DST-safe. */
export function studyDaysUntil(now: number, due: number): number {
  const a = studyDayStart(now);
  const b = studyDayStart(due);
  const day = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  return Math.round((day(b) - day(a)) / DAY_MS);
}

/** Is the card due at `now`? Every due check in the app goes through here. */
export function isDue(c: Pick<Card, 'due'>, now: number): boolean {
  return c.due <= now;
}

export function cardId(openingId: string, lineId: string): string {
  return `${openingId}/${lineId}`;
}

export function newCard(id: string, now: number): Card {
  return { id, ease: 2.5, intervalDays: 0, reps: 0, lapses: 0, due: now };
}

const clampEase = (e: number): number =>
  Math.min(EASE_MAX, Math.max(EASE_MIN, Math.round(e * 100) / 100));

/**
 * Grade a drill of the card at `now`. Grade 0 always lapses (back in 10 minutes). A clean
 * or hinted run on a card that is due grows the interval in whole study days. A run
 * before the card is due is practice: the interval keeps its size (a hint still costs
 * ease) and the next due date counts from now, so cramming cannot "master" a line.
 */
export function review(c: Card, g: Grade, now: number): Card {
  if (g === 0) {
    return {
      ...c,
      ease: clampEase(c.ease - 0.2),
      intervalDays: 0,
      reps: 0,
      lapses: c.lapses + 1,
      due: now + RELEARN_MS,
    };
  }
  if (!isDue(c, now)) {
    return {
      ...c,
      ease: g === 1 ? clampEase(c.ease - 0.15) : c.ease,
      // A card still in its 10-minute relearn step keeps that step.
      due: c.intervalDays >= 1 ? dueAfterDays(now, c.intervalDays) : c.due,
    };
  }
  let intervalDays: number;
  if (c.reps === 0) intervalDays = 1;
  else if (g === 1) intervalDays = Math.max(1, Math.round(c.intervalDays * 1.2));
  else intervalDays = c.reps === 1 ? 3 : Math.max(1, Math.round(c.intervalDays * c.ease));
  return {
    ...c,
    ease: clampEase(c.ease + (g === 1 ? -0.15 : 0.1)),
    intervalDays,
    reps: c.reps + 1,
    due: dueAfterDays(now, intervalDays),
  };
}

const validIds = new Set(
  ALL_OPENINGS.flatMap((o) => [o.main, ...o.sidelines].map((l) => cardId(o.id, l.id))),
);
const advancedIds = new Set(ALL_OPENINGS.filter((o) => o.advanced).map((o) => o.id));

export function dueCards(cards: Card[], now: number, opts: { includeAdvanced: boolean }): Card[] {
  return cards
    .filter((c) => validIds.has(c.id))
    .filter((c) => isDue(c, now))
    .filter((c) => opts.includeAdvanced || !advancedIds.has(c.id.split('/')[0]))
    .sort((a, b) => a.due - b.due);
}

export function progress(
  o: Opening,
  cards: Record<string, Card>,
  now: number = Date.now(),
): { learned: number; due: number; mastered: number; total: number } {
  const lines = [o.main, ...o.sidelines];
  let learned = 0;
  let due = 0;
  let mastered = 0;
  for (const line of lines) {
    const c = cards[cardId(o.id, line.id)];
    if (!c) continue;
    learned++;
    if (isDue(c, now)) due++;
    if (c.intervalDays >= MASTERED_DAYS) mastered++;
  }
  return { learned, due, mastered, total: lines.length };
}
