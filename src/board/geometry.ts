import type { Side } from '../data/types';

export const FILES = 'abcdefgh';

export interface RectLike {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Top-left corner of a square in board units (0..7), as displayed for this orientation. */
export function squareXY(sq: string, orientation: Side): { x: number; y: number } {
  const f = FILES.indexOf(sq[0]);
  const r = Number(sq[1]) - 1;
  return orientation === 'white' ? { x: f, y: 7 - r } : { x: 7 - f, y: r };
}

/** Square name at a displayed column/row (0..7, top-left origin). */
export function squareAtCell(col: number, row: number, orientation: Side): string {
  return orientation === 'white' ? `${FILES[col]}${8 - row}` : `${FILES[7 - col]}${row + 1}`;
}

/** Square under a pointer, given the board's client rect. Null when outside. */
export function squareAt(clientX: number, clientY: number, rect: RectLike, orientation: Side): string | null {
  if (rect.width <= 0 || rect.height <= 0) return null;
  const col = Math.floor(((clientX - rect.left) / rect.width) * 8);
  const row = Math.floor(((clientY - rect.top) / rect.height) * 8);
  if (col < 0 || col > 7 || row < 0 || row > 7) return null;
  return squareAtCell(col, row, orientation);
}

/** Pointer position in board units (unclamped). */
export function pointToUnits(clientX: number, clientY: number, rect: RectLike): { x: number; y: number } {
  return {
    x: ((clientX - rect.left) / rect.width) * 8,
    y: ((clientY - rect.top) / rect.height) * 8,
  };
}
