import type { Beat } from '../board/types';
import type { Trap } from '../data/types';

export type { Beat } from '../board/types';

/**
 * The Gambit Room's timing. A trap plays as: the start position under the overview
 * camera, a quick lead-in (several plies to a beat when the line is long), a slow
 * follow-camera approach over the two plies before the punchline, then the hero
 * 'punchline' camera on `punchlinePly` and a long hold while the stage goes dark.
 */
export const TIMING = {
  /** Hold on the start position (after the camera settles). */
  openHold: 300,
  /** Time budget for the whole lead-in, moves included. */
  leadBudget: 4000,
  /** Lead-in hold per beat: never longer, never shorter. */
  leadHoldMax: 360,
  leadHoldMin: 140,
  /** Plies before the punchline that play slowly under the follow camera. */
  slowPlies: 2,
  slowHold: 650,
  /** The punchline's hold: the dark stage, the hero camera and the caption. */
  punchHold: 2600,
  /** Estimated length of one 3D move (logic.ts arcMs tops out at 320 ms). */
  moveMs: 320,
  /** sequence.ts CAMERA_MS; a punchline camera move takes 1.4 times as long. */
  cameraMs: 700,
} as const;

/** Upper bound for the beats' playing time (ms), as playSequence runs them on the 3D board. */
export function beatsMs(beats: Beat[], opts: { moveMs?: number; cameraMs?: number } = {}): number {
  const move = opts.moveMs ?? TIMING.moveMs;
  const cam = opts.cameraMs ?? TIMING.cameraMs;
  let total = 0;
  for (const b of beats) {
    const camMs = b.camera ? (b.camera === 'punchline' ? cam * 1.4 : cam) : 0;
    total += Math.max(move, camMs) + b.holdMs;
  }
  return total;
}

/**
 * The beats that play a trap (see Beat: `ply` is the 0-based index of the move played,
 * -1 the start position). Ply indices only increase; the last beat is the punchline
 * with the 'punchline' camera. With reduced motion every hold is 0 and no beat moves
 * the camera (the screen then steps through by hand).
 */
export function beatsFor(t: Trap, opts: { reducedMotion?: boolean } = {}): Beat[] {
  const still = !!opts.reducedMotion;
  const p = Math.max(0, Math.min(t.punchlinePly, t.moves.length - 1));
  const slowFrom = Math.max(0, p - TIMING.slowPlies);
  const beats: Beat[] = [{ ply: -1, camera: 'overview', holdMs: TIMING.openHold }];

  // Lead-in: plies 0 .. slowFrom-1. A long one plays several plies per beat (the board
  // animates them together), counted back from the last so the lead-in lands on it.
  const lead = slowFrom;
  if (lead > 0) {
    const perBeat = TIMING.moveMs + TIMING.leadHoldMin;
    const maxBeats = Math.max(1, Math.floor(TIMING.leadBudget / perBeat));
    const stride = Math.max(1, Math.ceil(lead / maxBeats));
    const plies: number[] = [];
    for (let i = lead - 1; i >= 0; i -= stride) plies.unshift(i);
    const hold = Math.round(
      Math.min(TIMING.leadHoldMax, Math.max(TIMING.leadHoldMin, TIMING.leadBudget / plies.length - TIMING.moveMs)),
    );
    for (const ply of plies) beats.push({ ply, holdMs: hold });
  }

  // The approach: one ply at a time, the camera following each move, with its idea.
  for (let ply = slowFrom; ply < p; ply++) {
    beats.push({ ply, camera: 'follow', holdMs: TIMING.slowHold, caption: t.moves[ply].idea });
  }

  beats.push({ ply: p, camera: 'punchline', holdMs: TIMING.punchHold, caption: t.caption });

  if (!still) return beats;
  return beats.map(({ ply, caption }) => (caption === undefined ? { ply, holdMs: 0 } : { ply, holdMs: 0, caption }));
}
