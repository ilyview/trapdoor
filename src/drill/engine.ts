import { Chess } from 'chess.js';
import { fenAfter } from '../data/expand';
import type { Opening, Ply, Side } from '../data/types';
import { cardId, isDue, type Card, type Grade } from '../srs/schedule';

export interface DrillState {
  plies: Ply[];
  player: Side;
  index: number;
  /** Wrong attempts on the current ply. */
  misses: number;
  worstGrade: Grade;
  done: boolean;
}

export type MoveInput = string | { from: string; to: string; promotion?: string };

export interface SubmitResult {
  state: DrillState;
  result: 'correct' | 'hint' | 'reveal';
  opponentReply?: string;
  /** SAN actually applied ('' when the state did not advance). */
  played: string;
}

const isPlayerPly = (player: Side, index: number): boolean =>
  index % 2 === (player === 'white' ? 0 : 1);

function finish(s: DrillState): DrillState {
  return { ...s, done: s.index >= s.plies.length };
}

export function startDrill(plies: Ply[], player: Side): DrillState {
  const index = player === 'black' && plies.length > 0 ? 1 : 0;
  return finish({ plies, player, index, misses: 0, worstGrade: 2, done: false });
}

/** SAN as chess.js normalises it (check suffix included), or null if illegal. */
function normalise(fen: string, move: MoveInput): string | null {
  try {
    return new Chess(fen).move(move).san;
  } catch {
    return null;
  }
}

export function expectedSan(s: DrillState): string | null {
  return s.done ? null : (s.plies[s.index]?.san ?? null);
}

export function hintSquare(s: DrillState): string {
  if (s.done) return '';
  try {
    return new Chess(fenAfter(s.plies, s.index)).move(s.plies[s.index].san).from;
  } catch {
    return '';
  }
}

/** Move to the next ply, auto-playing the opponent's reply if it is their turn. */
function advance(s: DrillState): { state: DrillState; opponentReply?: string } {
  let index = s.index + 1;
  let opponentReply: string | undefined;
  if (index < s.plies.length && !isPlayerPly(s.player, index)) {
    opponentReply = s.plies[index].san;
    index++;
  }
  return { state: finish({ ...s, index, misses: 0 }), opponentReply };
}

export function submit(s: DrillState, move: MoveInput): SubmitResult {
  if (s.done) return { state: s, result: 'correct', played: '' };
  const fen = fenAfter(s.plies, s.index);
  const expected = normalise(fen, s.plies[s.index].san) ?? s.plies[s.index].san;
  const got = normalise(fen, move);

  if (got === expected) {
    const { state, opponentReply } = advance(s);
    return { state, result: 'correct', opponentReply, played: expected };
  }
  if (s.misses === 0) {
    const state: DrillState = { ...s, misses: 1, worstGrade: Math.min(s.worstGrade, 1) as Grade };
    return { state, result: 'hint', played: '' };
  }
  const { state, opponentReply } = advance({ ...s, worstGrade: 0 });
  return { state, result: 'reveal', opponentReply, played: expected };
}

/**
 * The line "Next line" serves: the most overdue due line, else the first line without a
 * card, else the one that comes due soonest (an early run of it is practice: see review()).
 */
export function pickLine(o: Opening, cards: Record<string, Card>, now: number): string {
  const ids = [o.main.id, ...o.sidelines.map((l) => l.id)];
  const have = ids.flatMap((id) => {
    const c = cards[cardId(o.id, id)];
    return c ? [{ id, c }] : [];
  });
  const due = have.filter((x) => isDue(x.c, now)).sort((a, b) => a.c.due - b.c.due);
  if (due.length) return due[0].id;
  const fresh = ids.find((id) => !cards[cardId(o.id, id)]);
  if (fresh) return fresh;
  return have.sort((a, b) => a.c.due - b.c.due)[0].id;
}
