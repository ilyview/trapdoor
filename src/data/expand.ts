import { Chess } from 'chess.js';
import type { Opening, Ply } from './types';

/** Full ply list from the start position for a line of the opening. */
export function expandLine(o: Opening, lineId: string): Ply[] {
  if (o.main.id === lineId) return o.main.moves;
  const side = o.sidelines.find((l) => l.id === lineId);
  if (!side) throw new Error(`Unknown line "${lineId}" in opening "${o.id}"`);
  return [...o.main.moves.slice(0, side.branchPly), ...side.moves];
}

/** FEN after playing the first n plies (n = 0 gives the start position). Throws on illegal SAN. */
export function fenAfter(plies: Ply[], n: number): string {
  const g = new Chess();
  for (let i = 0; i < n; i++) g.move(plies[i].san);
  return g.fen();
}
