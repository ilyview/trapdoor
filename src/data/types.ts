export type Side = 'white' | 'black';

export interface Arrow {
  from: string;
  to: string;
  tone?: 'move' | 'threat' | 'plan';
}

export interface Ply {
  san: string;
  idea: string;
  arrows?: Arrow[];
}

/** branchPly = number of main-line plies played before `moves` starts (0 for the main line). */
export interface Line {
  id: string;
  name: string;
  branchPly: number;
  moves: Ply[];
  deviation?: boolean;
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
