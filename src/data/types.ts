export type Side = 'white' | 'black';

export interface Arrow {
  from: string;
  to: string;
  tone?: 'move' | 'threat' | 'plan';
}

/** Annotation glyph shown after the move ("4. Nxe5!?"). Never part of the SAN. */
export type Glyph = '!' | '!?' | '?!' | '?' | '!!' | '??';

export interface Ply {
  san: string;
  idea: string;
  arrows?: Arrow[];
  glyph?: Glyph;
}

/** branchPly = number of main-line plies played before `moves` starts (0 for the main line). */
export interface Line {
  id: string;
  name: string;
  branchPly: number;
  moves: Ply[];
  /** The "if they don't play along" line: the opponent avoids the move the opening needs. One per opening. */
  deviation?: boolean;
  /** The opponent's strongest answer to an unsound gambit (chip kicker "Best defence"). */
  bestDefence?: boolean;
}

/** Trap moves are SAN plies from the initial position. */
export interface Trap {
  id: string;
  name: string;
  side: 'for' | 'against';
  moves: Ply[];
  punchlinePly: number;
  caption: string;
}

export interface Opening {
  id: string;
  name: string;
  eco: string;
  lichessName: string;
  side: Side;
  summary: string;
  honesty?: string;
  advanced?: boolean;
  main: Line;
  sidelines: Line[];
  traps: Trap[];
  plans: string[];
}
