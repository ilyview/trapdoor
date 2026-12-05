import type { ThreeBoardView } from '../board3d/three-board';
import { h } from './dom';
import './lazy3d.css';

/** What the stage says while three.js and the pieces load. */
export const LOADING_TEXT = 'Setting up the 3D board…';

/** The quiet "setting up" pill shown on the stage while the 3D board loads (starts hidden). */
export function loadingPill(cls = ''): HTMLParagraphElement {
  return h('p', { class: `board-loading${cls ? ` ${cls}` : ''}`, role: 'status', hidden: true }, LOADING_TEXT);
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
      throw err;
    });
  return { slot, ready };
}
