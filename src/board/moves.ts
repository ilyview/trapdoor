import { Chess, type Move, type Square } from 'chess.js';

/** Square -> piece code ("wN") for a position. Shared by the 2D and 3D boards. */
export function placement(chess: Chess): Map<string, string> {
  const out = new Map<string, string>();
  for (const row of chess.board()) {
    for (const p of row) if (p) out.set(p.square, `${p.color}${p.type.toUpperCase()}`);
  }
  return out;
}

/** Legal moves of the piece on `sq` (none for an empty square or the side not to move). */
export function legalFrom(chess: Chess, sq: string): Move[] {
  return chess.moves({ square: sq as Square, verbose: true });
}

/** True when `sq` holds a piece of the side to move. */
export function isOwn(chess: Chess, sq: string): boolean {
  const p = chess.get(sq as Square);
  return !!p && p.color === chess.turn();
}

/** Target square for a tap/drop on `sq`, mapping king→own rook to castling. Null if not legal. */
export function resolveTarget(chess: Chess, from: string, sq: string): string | null {
  const moves = legalFrom(chess, from);
  if (moves.some((m) => m.to === sq)) return sq;
  const p = chess.get(from as Square);
  const t = chess.get(sq as Square);
  if (p?.type === 'k' && t?.type === 'r' && t.color === p.color) {
    const kingside = sq[0] > from[0];
    const castle = moves.find((m) => (kingside ? m.isKingsideCastle() : m.isQueensideCastle()));
    if (castle) return castle.to;
  }
  return null;
}

/** Readable name of a piece code: "white knight". */
export function describePiece(code: string): string {
  const names: Record<string, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
  return `${code[0] === 'w' ? 'white' : 'black'} ${names[code[1].toLowerCase()]}`;
}
