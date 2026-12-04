import type { Arrow, Side } from '../data/types';

export type Promotion = 'q' | 'r' | 'b' | 'n';

/** A move as the board reports it. Castling is the king's two-square move (e1g1). */
export type Uci = { from: string; to: string; promotion?: Promotion };

export type HighlightTone = 'hint' | 'error' | 'ok';

export interface BoardView {
  setPosition(fen: string, opts?: { lastMove?: [string, string]; animate?: boolean }): Promise<void>;
  setArrows(a: Arrow[]): void;
  setHighlight(sq: string | null, tone?: HighlightTone): void;
  setOrientation(s: Side): void;
  setInteractive(on: boolean): void;
  onMove(cb: (uci: { from: string; to: string; promotion?: Promotion }) => void): void;
  destroy(): void;
}

/** Camera presets for the 3D board (Task 13). */
export interface CameraApi {
  goTo(p: 'overview' | 'follow' | 'punchline', ms: number): Promise<void>;
}
