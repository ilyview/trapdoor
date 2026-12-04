import type { Arrow, Side } from '../data/types';

export type Promotion = 'q' | 'r' | 'b' | 'n';

/** A move as the board reports it. Castling is the king's two-square move (e1g1). */
export type Uci = { from: string; to: string; promotion?: Promotion };

export type HighlightTone = 'hint' | 'error' | 'ok';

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

/** Camera presets for the 3D board (Task 13). */
export interface CameraApi {
  goTo(p: 'overview' | 'follow' | 'punchline', ms: number): Promise<void>;
}
