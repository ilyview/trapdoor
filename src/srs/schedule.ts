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

export function cardId(openingId: string, lineId: string): string {
  return `${openingId}/${lineId}`;
}

export function newCard(id: string, now: number): Card {
  return { id, ease: 2.5, intervalDays: 0, reps: 0, lapses: 0, due: now };
}

const clampEase = (e: number): number =>
  Math.min(EASE_MAX, Math.max(EASE_MIN, Math.round(e * 100) / 100));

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
  let intervalDays: number;
  if (c.reps === 0) intervalDays = 1;
  else if (g === 1) intervalDays = Math.max(1, c.intervalDays * 1.2);
  else intervalDays = c.reps === 1 ? 3 : c.intervalDays * c.ease;
  return {
    ...c,
    ease: clampEase(c.ease + (g === 1 ? -0.15 : 0.1)),
    intervalDays,
    reps: c.reps + 1,
    due: now + intervalDays * DAY_MS,
  };
}

const validIds = new Set(
  ALL_OPENINGS.flatMap((o) => [o.main, ...o.sidelines].map((l) => cardId(o.id, l.id))),
);
const advancedIds = new Set(ALL_OPENINGS.filter((o) => o.advanced).map((o) => o.id));

export function dueCards(cards: Card[], now: number, opts: { includeAdvanced: boolean }): Card[] {
  return cards
    .filter((c) => validIds.has(c.id))
    .filter((c) => c.due <= now)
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
    if (c.due <= now) due++;
    if (c.intervalDays >= MASTERED_DAYS) mastered++;
  }
  return { learned, due, mastered, total: lines.length };
}
