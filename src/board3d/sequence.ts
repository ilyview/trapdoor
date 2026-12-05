import type { Beat, BoardView, CameraApi } from '../board/types';
import { prefersReducedMotion } from './logic';

/** A played line: FEN after n plies (`fens[0]` = start) and the [from, to] of each ply. Same shape as Explore's `walk()`. */
export interface SequencePath {
  fens: string[];
  moves: [string, string][];
}

export interface SequenceOptions {
  /** Defaults to the user's prefers-reduced-motion. */
  reducedMotion?: boolean;
  /** Stop between beats (the promise then resolves early; nothing throws). */
  signal?: AbortSignal;
  /** Camera move length, ms (default 700; a punchline gets 1.4×). */
  cameraMs?: number;
  /** Called as each beat starts (captions). */
  onBeat?: (beat: Beat, index: number) => void;
}

export const CAMERA_MS = 700;

/**
 * Play a trap on the board, beat by beat (Task 14's Gambit Room).
 *
 * For each beat in order: if it names a camera preset, the camera starts moving there as
 * the beat's move plays (both begin together, so 'follow' and 'punchline' aim at the
 * move being played); the board shows the position after `beat.ply` (see `Beat`), and
 * once both have settled the beat holds for `holdMs`.
 *
 * With reduced motion every position is applied instantly, the camera never moves and
 * the only waits are the beats' own `holdMs`.
 */
export async function playSequence(
  view: BoardView & { camera: CameraApi },
  beats: Beat[],
  path: SequencePath,
  opts: SequenceOptions = {},
): Promise<void> {
  const still = opts.reducedMotion ?? prefersReducedMotion();
  const camMs = opts.cameraMs ?? CAMERA_MS;
  const aborted = () => !!opts.signal?.aborted;
  for (let i = 0; i < beats.length; i++) {
    if (aborted()) return;
    const beat = beats[i];
    opts.onBeat?.(beat, i);
    const n = Math.max(0, Math.min(path.fens.length - 1, beat.ply + 1));
    const lastMove = n > 0 ? path.moves[n - 1] : undefined;
    const moved = view.setPosition(path.fens[n], { lastMove, animate: !still });
    const cam = beat.camera && !still ? view.camera.goTo(beat.camera, beat.camera === 'punchline' ? camMs * 1.4 : camMs) : null;
    await Promise.all([moved, cam]);
    if (aborted()) return;
    if (beat.holdMs > 0) await sleep(beat.holdMs, opts.signal);
  }
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const t = setTimeout(done, ms);
    function done() {
      clearTimeout(t);
      signal?.removeEventListener('abort', done);
      resolve();
    }
    signal?.addEventListener('abort', done);
  });
}
