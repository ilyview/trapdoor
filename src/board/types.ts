import type { Arrow, Side } from '../data/types';

export type Promotion = 'q' | 'r' | 'b' | 'n';

/** A move as the board reports it. Castling is the king's two-square move (e1g1). */
export type Uci = { from: string; to: string; promotion?: Promotion };

/**
 * 'hint': lights out on everything but this square, with a ring (Drill's hint).
 * 'focus': a soft pool of light on this square, no ring; with no last move it is the
 * only light on a board in shadow (Explore's start), and beside a hint it lights a
 * second square (the checked king at a trap's punchline). 'error' / 'ok': a flash.
 * `setHighlight(null)` clears both the hint and the focus.
 */
export type HighlightTone = 'hint' | 'focus' | 'error' | 'ok';

export interface BoardView {
  /**
   * Show a position (resolves when any animation ends). This is also how the caller
   * answers an emitted move: pass the new FEN to accept it, or the old FEN to restore
   * the board after a wrong move. Either way it unfreezes input.
   */
  setPosition(fen: string, opts?: { lastMove?: [string, string]; animate?: boolean }): Promise<void>;
  setArrows(a: Arrow[]): void;
  setHighlight(sq: string | null, tone?: HighlightTone): void;
  setOrientation(s: Side): void;
  /**
   * Allow or block move input (off by default). Escape hatch: `setInteractive(true)`
   * while the board is frozen after a move drops the optimistic move, snaps the pieces
   * back to the last `setPosition` FEN and accepts input again (nothing is emitted).
   */
  setInteractive(on: boolean): void;
  /**
   * Called with each legal move the player makes. The board never applies the move
   * itself: it shows it optimistically and ignores all input until the caller calls
   * `setPosition` (to accept it, or to restore the old FEN on a wrong move).
   */
  onMove(cb: (uci: { from: string; to: string; promotion?: Promotion }) => void): void;
  destroy(): void;
}

/**
 * Camera presets for the 3D board. 'overview': a three-quarter view of the whole board
 * from the player's side. 'follow': closer, on the last move's squares. 'punchline': a
 * low hero angle on the last move's target square. Eased over `ms`; instant with
 * reduced motion or `ms <= 0`. Resolves when the camera arrives.
 */
export interface CameraApi {
  goTo(p: 'overview' | 'follow' | 'punchline', ms: number): Promise<void>;
}

export type CameraPreset = 'overview' | 'follow' | 'punchline';

/**
 * One step of a played sequence (the Gambit Room, Task 14). `ply` is the 0-based index
 * of the move played in this beat: the board shows the position after it (with it as
 * the last move); -1 shows the starting position. `camera`, if set, moves the 3D
 * camera to that preset as the move plays; then the board holds for `holdMs`.
 */
export type Beat = { ply: number; camera?: 'overview' | 'follow' | 'punchline'; holdMs: number; caption?: string };
