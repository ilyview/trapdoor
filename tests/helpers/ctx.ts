import { vi } from 'vitest';
import type { AppContext } from '../../src/app/context';
import { ALL_OPENINGS } from '../../src/data/openings';
import { cardId, newCard, type Card } from '../../src/srs/schedule';
import { defaultState, type AppState, type Store } from '../../src/srs/store';

export const NOW = 1_800_000_000_000;
const DAY = 86_400_000;

/** A learned card, due `dueInDays` from NOW (negative or 0 = due). */
export function card(openingId: string, lineId: string, dueInDays: number, intervalDays = 3): Card {
  return { ...newCard(cardId(openingId, lineId), NOW), reps: 2, intervalDays, due: NOW + dueInDays * DAY };
}

export function makeCtx(cards: Card[] = [], patch: Partial<AppState> = {}): AppContext & { saves: number } {
  const state: AppState = { ...defaultState(), ...patch, cards: Object.fromEntries(cards.map((c) => [c.id, c])) };
  const store: Store = { load: () => state, save: vi.fn() };
  const ctx = {
    store,
    openings: ALL_OPENINGS,
    state,
    saves: 0,
    save() {
      ctx.saves++;
      store.save(state);
    },
    navigate: vi.fn(),
    now: () => NOW,
  };
  return ctx;
}
