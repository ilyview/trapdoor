import type { Opening } from '../data/types';
import { cardId, dueCards, progress } from '../srs/schedule';
import type { AppState } from '../srs/store';

export interface DueSummary {
  count: number;
  /** ceil(count × 1.5): about a minute and a half per line. */
  minutes: number;
  /** Openings with something due, most overdue first. */
  openings: Opening[];
  /** The most overdue line, if any. */
  first: { opening: Opening; lineId: string } | null;
}

/** What is due now. Advanced openings (the Najdorf) only count when the setting allows it. */
export function dueSummary(state: AppState, openings: Opening[], now: number): DueSummary {
  const due = dueCards(Object.values(state.cards), now, { includeAdvanced: state.settings.includeAdvanced });
  const byId = new Map(openings.map((o) => [o.id, o]));
  const seen: Opening[] = [];
  let first: DueSummary['first'] = null;
  for (const c of due) {
    const [oid, lineId] = c.id.split('/');
    const o = byId.get(oid);
    if (!o) continue;
    if (!first) first = { opening: o, lineId };
    if (!seen.includes(o)) seen.push(o);
  }
  return { count: due.length, minutes: Math.ceil(due.length * 1.5), openings: seen, first };
}

export const linesDue = (n: number): string => `${n} ${n === 1 ? 'line' : 'lines'} due`;
export const aboutMinutes = (m: number): string => `about ${m} ${m === 1 ? 'minute' : 'minutes'}`;

/** "Italian Game", "Italian Game and Evans Gambit", "A, B and C", "A, B, C and 2 more". */
export function listNames(names: string[], max = 3): string {
  if (names.length <= 1) return names[0] ?? '';
  if (names.length <= max) return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
  return `${names.slice(0, max).join(', ')} and ${names.length - max} more`;
}

/** The first opening (in list order) that still has unlearned lines; advanced ones only if allowed. */
export function nextToLearn(state: AppState, openings: Opening[], now: number): Opening {
  const allowed = openings.filter((o) => state.settings.includeAdvanced || !o.advanced);
  return (
    allowed.find((o) => {
      const p = progress(o, state.cards, now);
      return p.learned < p.total;
    }) ??
    allowed[0] ??
    openings[0]
  );
}

/**
 * The line Home previews: the most overdue line when something is due, otherwise the
 * first unlearned line of the next opening still to learn. `due` says which (and where Home's
 * main action goes: Drill when due, Explore otherwise).
 */
export function upNext(state: AppState, openings: Opening[], now: number): { opening: Opening; lineId: string; due: boolean } {
  const s = dueSummary(state, openings, now);
  if (s.first) return { ...s.first, due: true };
  const o = nextToLearn(state, openings, now);
  const line = [o.main, ...o.sidelines].find((l) => !state.cards[cardId(o.id, l.id)]) ?? o.main;
  return { opening: o, lineId: line.id, due: false };
}
