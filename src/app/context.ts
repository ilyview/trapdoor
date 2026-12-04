import type { Opening } from '../data/types';
import type { AppState, Store } from '../srs/store';

/**
 * Everything a screen needs. `state` is the live object: screens mutate it and
 * then call `save()`, which persists it and refreshes the shell (rail, due card).
 */
export interface AppContext {
  store: Store;
  openings: Opening[];
  state: AppState;
  save(): void;
  navigate(hash: string): void;
  now(): number;
}

export type ScreenParams = Record<string, string | undefined>;

/** A screen mounts into `el` and returns its unmount function. */
export type MountFn = (el: HTMLElement, params: ScreenParams, ctx: AppContext) => () => void;
