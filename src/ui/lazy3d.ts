import type { ThreeBoardView } from '../board3d/three-board';
import { h } from './dom';
import './lazy3d.css';

/** What the stage says while three.js and the pieces load. */
export const LOADING_TEXT = 'Setting up the 3D board…';

/** The quiet "setting up" pill shown on the stage while the 3D board loads (starts hidden). */
export function loadingPill(cls = ''): HTMLParagraphElement {
  return h('p', { class: `board-loading${cls ? ` ${cls}` : ''}`, role: 'status', hidden: true }, LOADING_TEXT);
}

const RELOAD_KEY = 'trapdoor:3d-reload';

/**
 * A new service worker can delete the old precache under an open tab, so the lazy three.js
 * chunk (old hash) 404s while we are online. Reload once to pick up the new build; the
 * sessionStorage flag keeps a genuinely broken chunk from looping. Returns true if it reloaded.
 */
export function reloadOnceForStaleChunk(
  online: boolean = navigator.onLine,
  store: Pick<Storage, 'getItem' | 'setItem'> | undefined = safeSession(),
  reload: () => void = () => window.location.reload(),
): boolean {
  if (!online || !store) return false;
  try {
    if (store.getItem(RELOAD_KEY)) return false;
    store.setItem(RELOAD_KEY, '1');
  } catch {
    return false;
  }
  reload();
  return true;
}

function safeSession(): Storage | undefined {
  try {
    return window.sessionStorage;
  } catch {
    return undefined;
  }
}

/**
 * Start the 3D board out of sight: a slot (`<slotClass> <slotClass>--loading`) goes into
 * `host` at once, and three.js arrives through a dynamic import (never statically, so
 * it stays out of the first load). `ready` resolves with the board once it is up (the
 * caller then shows it by removing the `--loading` class); if three.js or WebGL fails
 * it rejects and the slot is already gone. Shared by Drill and the Gambit Room.
 */
export function start3d(host: HTMLElement, slotClass: string): { slot: HTMLElement; ready: Promise<ThreeBoardView> } {
  const slot = h('div', { class: `${slotClass} ${slotClass}--loading` });
  host.append(slot);
  const ready = import('../board3d/three-board')
    .then(({ createThreeBoard }) => createThreeBoard(slot))
    .catch((err: unknown) => {
      slot.remove();
      // A failed import while online is most likely a chunk the new build replaced (a WebGL failure also lands
      // here: one reload then costs little, and the sessionStorage guard stops any loop).
      reloadOnceForStaleChunk();
      throw err;
    });
  return { slot, ready };
}


/**
 * Bring a loaded 3D slot up over the 2D board: the canvas fades in on top (the panel
 * token) while the 2D board fades out under it, then `done` drops the 2D board. With
 * reduced motion it is an instant swap. Returns `finish`, which ends the fade at once
 * (for a swap back or an unmount mid-fade); `done` runs exactly once.
 */
export function reveal3d(slot: HTMLElement, slotClass: string, done: () => void): () => void {
  const host = slot.parentElement;
  const board2d = host?.querySelector<HTMLElement>(':scope > .tb-board') ?? null;
  let finished = false;
  let timer: number | undefined;
  const finish = () => {
    if (finished) return;
    finished = true;
    if (timer !== undefined) clearTimeout(timer);
    slot.removeEventListener('transitionend', onEnd);
    slot.classList.remove('board3d-in', 'board3d-in--on');
    board2d?.classList.remove('board2d-out');
    done();
  };
  const onEnd = (e: TransitionEvent) => {
    if (e.target === slot && e.propertyName === 'opacity') finish();
  };
  slot.classList.remove(`${slotClass}--loading`);
  const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce || !host) {
    finish();
    return finish;
  }
  slot.classList.add('board3d-in');
  board2d?.classList.add('board2d-out');
  void slot.getBoundingClientRect();
  slot.classList.add('board3d-in--on');
  slot.addEventListener('transitionend', onEnd);
  // transitionend never comes if the tab is hidden or the transition is cut: a fallback.
  const ms = parseFloat(getComputedStyle(slot).transitionDuration) * 1000;
  timer = window.setTimeout(finish, (Number.isFinite(ms) ? ms : 220) + 80);
  return finish;
}
