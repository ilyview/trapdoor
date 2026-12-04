import type { Card } from './schedule';

export interface AppState {
  version: 1;
  cards: Record<string, Card>;
  settings: { boardMode: '2d' | '3d'; includeAdvanced: boolean };
  notice?: string;
}

export interface Store {
  load(): AppState;
  save(s: AppState): void;
}

export function defaultState(): AppState {
  return { version: 1, cards: {}, settings: { boardMode: '2d', includeAdvanced: false } };
}

const RESET_NOTICE = 'Your saved progress could not be read, so it was reset.';
const UNAVAILABLE_NOTICE = 'Saving is not available in this browser, so progress will not be kept.';

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

function isCard(v: unknown): v is Card {
  return (
    isObj(v) &&
    typeof v.id === 'string' &&
    ['ease', 'intervalDays', 'reps', 'lapses', 'due'].every(
      (k) => typeof v[k] === 'number' && Number.isFinite(v[k] as number),
    )
  );
}

function parse(raw: string): AppState | null {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isObj(data) || data.version !== 1) return null;
  const { cards, settings } = data;
  if (!isObj(cards) || !isObj(settings)) return null;
  if (settings.boardMode !== '2d' && settings.boardMode !== '3d') return null;
  if (typeof settings.includeAdvanced !== 'boolean') return null;
  if (!Object.values(cards).every(isCard)) return null;
  return {
    version: 1,
    cards: cards as Record<string, Card>,
    settings: { boardMode: settings.boardMode, includeAdvanced: settings.includeAdvanced },
  };
}

export function createStore(storage?: Storage, key = 'trapdoor:v1'): Store {
  return {
    load(): AppState {
      if (!storage) return { ...defaultState(), notice: UNAVAILABLE_NOTICE };
      let raw: string | null;
      try {
        raw = storage.getItem(key);
      } catch {
        return { ...defaultState(), notice: UNAVAILABLE_NOTICE };
      }
      if (raw === null) return defaultState();
      return parse(raw) ?? { ...defaultState(), notice: RESET_NOTICE };
    },
    save(s: AppState): void {
      if (!storage) return;
      try {
        const { notice: _notice, ...rest } = s;
        storage.setItem(key, JSON.stringify(rest));
      } catch {
        // quota or access errors must never crash the app
      }
    },
  };
}
