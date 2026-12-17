/**
 * The printable A4 cheat sheet of an opening: a data model built from the opening data
 * (through the same expansion helpers the app uses) and its HTML. Pure: no DOM, no
 * `import.meta.env`, so the node render script (scripts/render-cheatsheets.mjs, `npm run sheets`)
 * and the unit tests both load it. Not part of the app bundle.
 */
import { Chess } from 'chess.js';
import { expandLine, fenAfter } from '../data/expand';
import type { Opening, Ply, Side, Trap } from '../data/types';

// ------------------------------------------------------------------ notation

const FIGURINES: Record<string, string> = { K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘' };

/**
 * SAN with figurines: piece letters become ♔♕♖♗♘ ("Nxe5" → "♘xe5", "fxg1=N+" → "fxg1=♘+").
 * In SAN the only capitals are piece letters and the O of castling, so castling, files,
 * captures, checks and annotation glyphs pass through unchanged.
 */
export function figurine(san: string): string {
  return san.replace(/[KQRBN]/g, (c) => FIGURINES[c]);
}

/** One ply in figurine notation, with its move number when it needs one. */
export interface SheetMove {
  /** 0-based ply index from the start position. */
  ply: number;
  /** "4." before White's ply; "4…" before a Black ply that opens a run; else null. */
  num: string | null;
  /** Figurine SAN plus glyph: "♘xe5!?". */
  text: string;
}

/** Plies as movetext tokens: "1. e4 e5 2. ♘f3 …". The first ply always carries its number. */
export function movetext(plies: Ply[], from = 0, to = plies.length): SheetMove[] {
  const out: SheetMove[] = [];
  for (let i = from; i < to; i++) {
    const no = Math.floor(i / 2) + 1;
    const white = i % 2 === 0;
    const num = white ? `${no}.` : i === from ? `${no}…` : null;
    out.push({ ply: i, num, text: `${figurine(plies[i].san)}${plies[i].glyph ?? ''}` });
  }
  return out;
}

/** "6… ♕xh8" for one ply (the label the app shows, in figurines). */
export function plyLabel(i: number, ply: Ply): string {
  const no = Math.floor(i / 2) + 1;
  const text = `${figurine(ply.san)}${ply.glyph ?? ''}`;
  return i % 2 === 0 ? `${no}. ${text}` : `${no}… ${text}`;
}

// ------------------------------------------------------------------ model

export interface SheetIdea {
  ply: number;
  /** The move the idea belongs to: "2… f5!?". */
  label: string;
  /** Ply.idea, verbatim. */
  text: string;
}

export interface SheetTrap {
  id: string;
  name: string;
  side: Trap['side'];
  /** "Your trap" / "Trap against you". */
  tag: string;
  /** The trap's moves up to and including the punchline. */
  moves: SheetMove[];
  punchlinePly: number;
  /** "6… ♕xh8". */
  punchline: string;
  /** Ply index of the blunder (the last ?? or ? up to the punchline), or null. */
  mistakePly: number | null;
  /** Trap.caption, verbatim. */
  caption: string;
  /** The position after the punchline, which the diagram shows. */
  fen: string;
  /** The punchline move's squares. */
  from: string;
  to: string;
}

export interface Sheet {
  id: string;
  name: string;
  eco: string;
  side: Side;
  /** "You play White". */
  sideLine: string;
  /** Opening.honesty, verbatim, for the unsound gambits. */
  honesty: string | null;
  advanced: boolean;
  /** The full main line from the start position. */
  main: SheetMove[];
  /** 1–2 idea sentences from the main line, verbatim, shown as the plan. */
  ideas: SheetIdea[];
  traps: SheetTrap[];
}

/** Most traps a sheet shows. */
export const MAX_TRAPS = 3;
/** Most idea sentences a sheet shows. */
export const MAX_IDEAS = 2;

const sideName = (s: Side) => (s === 'white' ? 'White' : 'Black');

/**
 * The main-line plies (0-based, the player's own moves) whose ideas carry each opening,
 * picked by hand: the move that defines the opening and the plan it sets up. The sheet
 * prints their idea text verbatim; tests/print/cheatsheets.test.ts keeps them valid.
 */
export const KEY_PLIES: Record<string, number[]> = {
  'accelerated-london': [2, 16], // Bf4 before e3; Ne5
  italian: [4, 6], // Bc4 at f7; c3 for d4
  evans: [6, 10], // b4!?; d4
  'ruy-lopez': [4, 20], // Bb5; d4
  halloween: [6, 8], // Nxe5!?; d4
  alien: [10, 12], // Nxf7!?; Nf3 for Ne5+
  bertin: [8, 10], // g3!?; O-O!?
  latvian: [3, 11], // f5!?; Qg6
  'caro-kann': [3, 7], // d5; Bf5
  najdorf: [9, 11], // a6; e5
  albin: [3, 5], // e5!?; d4
  'kings-indian': [11, 19], // e5; f5
};

/**
 * The main line's key ideas: the hand-picked KEY_PLIES, or for an opening without them,
 * the player's moves marked with a glyph ("!?") filled up from the player's last move of
 * the line. Returned in move order; text verbatim.
 */
export function keyIdeas(o: Opening, plies: Ply[] = expandLine(o, o.main.id)): SheetIdea[] {
  const own = o.side === 'white' ? 0 : 1;
  const ownPlies = plies.map((_, i) => i).filter((i) => i % 2 === own);
  const curated = KEY_PLIES[o.id]?.filter((i) => ownPlies.includes(i));
  const picked: number[] = curated?.length ? curated.slice(0, MAX_IDEAS) : ownPlies.filter((i) => plies[i].glyph).slice(0, MAX_IDEAS);
  for (let k = ownPlies.length - 1; k >= 0 && picked.length < MAX_IDEAS; k--) {
    if (!picked.includes(ownPlies[k])) picked.push(ownPlies[k]);
  }
  return picked
    .sort((a, b) => a - b)
    .map((i) => ({ ply: i, label: plyLabel(i, plies[i]), text: plies[i].idea }));
}

/** The blunder that lets a trap spring: the last ply up to the punchline marked ?? or ?. */
function mistakeOf(t: Trap): number | null {
  for (let i = Math.min(t.punchlinePly, t.moves.length - 1); i >= 0; i--) {
    const g = t.moves[i].glyph;
    if (g === '??' || g === '?') return i;
  }
  return null;
}

export function sheetTrap(t: Trap): SheetTrap {
  const p = t.punchlinePly;
  const g = new Chess();
  for (let i = 0; i < p; i++) g.move(t.moves[i].san);
  const m = g.move(t.moves[p].san);
  return {
    id: t.id,
    name: t.name,
    side: t.side,
    tag: t.side === 'for' ? 'Your trap' : 'Trap against you',
    moves: movetext(t.moves, 0, p + 1),
    punchlinePly: p,
    punchline: plyLabel(p, t.moves[p]),
    mistakePly: mistakeOf(t),
    caption: t.caption,
    fen: fenAfter(t.moves, p + 1),
    from: m.from,
    to: m.to,
  };
}

export function buildSheet(o: Opening): Sheet {
  const main = expandLine(o, o.main.id);
  return {
    id: o.id,
    name: o.name,
    eco: o.eco,
    side: o.side,
    sideLine: `You play ${sideName(o.side)}`,
    honesty: o.honesty ?? null,
    advanced: !!o.advanced,
    main: movetext(main),
    ideas: keyIdeas(o, main),
    traps: o.traps.slice(0, MAX_TRAPS).map(sheetTrap),
  };
}

// ------------------------------------------------------------------ diagram

/** The app's 2D board colours (src/styles/tokens.css). */
export const BOARD = {
  light: '#a1978c',
  dark: '#4d4640',
  frame: '#2d2824',
  /** --color-board-spotlight on the punchline squares. */
  spot: 'rgba(255,230,170,0.42)',
  /** Deep print gold for the punchline ring and arrow. */
  ring: '#c9a14e',
};

const FILES = 'abcdefgh';

/** Display cell of a square (0..7 from the top-left) for an orientation. */
export function cell(sq: string, side: Side): { x: number; y: number } {
  const f = FILES.indexOf(sq[0]);
  const r = Number(sq[1]) - 1;
  return side === 'white' ? { x: f, y: 7 - r } : { x: 7 - f, y: r };
}

/** Square → piece code ("wN") of a FEN. */
export function piecesOf(fen: string): [string, string][] {
  const out: [string, string][] = [];
  for (const row of new Chess(fen).board()) {
    for (const p of row) if (p) out.push([p.square, `${p.color}${p.type.toUpperCase()}`]);
  }
  return out;
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;

/**
 * A static SVG diagram of a trap's punchline position, from the player's side: app board
 * colours, the punchline's from/to squares lit, a gold ring and arrow for the move, and
 * file/rank coordinates in the margin. `piece(code)` gives each piece picture's href.
 */
export function diagramSvg(t: Pick<SheetTrap, 'fen' | 'from' | 'to'>, side: Side, piece: (code: string) => string): string {
  const m = 0.42; // coordinate margin, in squares
  const parts: string[] = [];
  parts.push(`<rect x="${-m}" y="${-m}" width="${8 + 2 * m}" height="${8 + 2 * m}" rx="0.14" fill="${BOARD.frame}"/>`);
  parts.push(`<rect width="8" height="8" fill="${BOARD.dark}"/>`);
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) if ((x + y) % 2 === 0) parts.push(`<rect x="${x}" y="${y}" width="1" height="1" fill="${BOARD.light}"/>`);
  }
  const f = cell(t.from, side);
  const to = cell(t.to, side);
  parts.push(`<rect x="${f.x}" y="${f.y}" width="1" height="1" fill="${BOARD.spot}"/>`);
  parts.push(`<rect x="${to.x}" y="${to.y}" width="1" height="1" fill="${BOARD.spot}"/>`);
  for (const [sq, code] of piecesOf(t.fen)) {
    const c = cell(sq, side);
    parts.push(`<image href="${piece(code)}" x="${r3(c.x + 0.04)}" y="${r3(c.y + 0.04)}" width="0.92" height="0.92"/>`);
  }
  parts.push(
    `<rect x="${to.x + 0.05}" y="${to.y + 0.05}" width="0.9" height="0.9" rx="0.08" fill="none" stroke="${BOARD.ring}" stroke-width="0.075"/>`,
  );
  // The move as an arrow from the centre of `from` to the edge of `to`, drawn over the pieces.
  const ax = f.x + 0.5;
  const ay = f.y + 0.5;
  const bx = to.x + 0.5;
  const by = to.y + 0.5;
  const len = Math.hypot(bx - ax, by - ay);
  const ux = (bx - ax) / len;
  const uy = (by - ay) / len;
  const hx = bx - ux * 0.36; // head tip, short of the target piece's centre
  const hy = by - uy * 0.36;
  const base = 0.3; // head length
  const w = 0.17; // head half-width
  const bx2 = hx - ux * base;
  const by2 = hy - uy * base;
  parts.push(
    `<g opacity="0.85"><line x1="${r3(ax)}" y1="${r3(ay)}" x2="${r3(bx2)}" y2="${r3(by2)}" stroke="${BOARD.ring}" stroke-width="0.13" stroke-linecap="round"/>` +
      `<polygon points="${r3(hx)},${r3(hy)} ${r3(bx2 - uy * w)},${r3(by2 + ux * w)} ${r3(bx2 + uy * w)},${r3(by2 - ux * w)}" fill="${BOARD.ring}"/></g>`,
  );
  // Coordinates in the frame.
  for (let i = 0; i < 8; i++) {
    const file = side === 'white' ? FILES[i] : FILES[7 - i];
    const rank = side === 'white' ? 8 - i : i + 1;
    parts.push(`<text x="${i + 0.5}" y="${8 + m * 0.62}" class="dg-coord" text-anchor="middle">${file}</text>`);
    parts.push(`<text x="${-m / 2}" y="${i + 0.5}" class="dg-coord" text-anchor="middle" dominant-baseline="central">${rank}</text>`);
  }
  return `<svg class="dg" viewBox="${-m} ${-m} ${8 + 2 * m} ${8 + 2 * m}" xmlns="http://www.w3.org/2000/svg" role="img" data-fen="${t.fen}">${parts.join('')}</svg>`;
}

// ------------------------------------------------------------------ HTML

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Escaped move text with each figurine in a span (the print face sets its size and spacing). */
const mv = (s: string) => esc(s).replace(/[♔-♟]/g, (c) => `<span class="fg">${c}</span>`);

function movesHtml(moves: SheetMove[], mark: Record<number, string> = {}): string {
  return moves
    .map((m) => {
      const cls = mark[m.ply] ? ` class="${mark[m.ply]}"` : '';
      return `${m.num ? `<span class="mn">${m.num}</span>` : ''}<span${cls}>${mv(m.text)}</span>`;
    })
    .join(' ');
}

/** Main line as numbered rows (White, Black). */
function mainRows(moves: SheetMove[]): string {
  const rows: string[] = [];
  for (let i = 0; i < moves.length; i += 2) {
    const w = moves[i];
    const b = moves[i + 1];
    rows.push(
      `<li><span class="mn">${Math.floor(w.ply / 2) + 1}</span><span class="mw">${mv(w.text)}</span><span class="mb">${b ? mv(b.text) : ''}</span></li>`,
    );
  }
  return rows.join('');
}

/**
 * The pieces' attribution, as written in CREDITS.md (the "Cardinal" bullet, markdown stripped):
 * "the Cardinal piece set by sadsnake1, taken from Lichess (…), licensed CC BY-NC-SA 4.0 (…)".
 */
export function piecesCredit(creditsMd: string): string {
  const m = creditsMd.match(/`public\/pieces\/\*\.svg` — ([\s\S]*?CC BY-NC-SA 4\.0\*\* \([^)]*\))/);
  if (!m) throw new Error('CREDITS.md: Cardinal attribution not found');
  const text = m[1].replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();
  return `Pieces: ${text}.`;
}

export interface SheetAssets {
  /** href of a piece picture ("wN" → file URL or data URI). */
  piece: (code: string) => string;
  /** The pieces' credit line, from CREDITS.md. */
  credit: string;
}

export function sheetHtml(s: Sheet, a: SheetAssets): string {
  const traps = s.traps
    .map((t, i) => {
      const mark: Record<number, string> = { [t.punchlinePly]: 'punch' };
      if (t.mistakePly !== null) mark[t.mistakePly] = 'blunder';
      return `<article class="trap trap--${t.side}" data-trap="${t.id}">
  <figure class="trap__board">${diagramSvg(t, s.side, a.piece)}</figure>
  <div class="trap__body">
    <p class="trap__kicker"><span class="trap__tag">${esc(t.tag)}${s.traps.length > 1 ? ` ${i + 1}` : ''}</span></p>
    <h3 class="trap__name">${esc(t.name)}</h3>
    <p class="trap__punch"><span class="trap__punch-label">Punchline</span> <span class="trap__punch-move">${mv(t.punchline)}</span></p>
    <p class="trap__caption">${esc(t.caption)}</p>
    <p class="trap__line">${movesHtml(t.moves, mark)}</p>
  </div>
</article>`;
    })
    .join('\n');
  const ideas = s.ideas
    .map((d) => `<li><span class="idea__move">${mv(d.label)}</span><span class="idea__text">${esc(d.text)}</span></li>`)
    .join('');
  return `<main class="sheet sheet--${s.side}${s.traps.length === 1 ? ' sheet--one-trap' : ''}" data-opening="${s.id}">
<header class="head">
  <p class="head__brand"><span class="mark" aria-hidden="true"></span>Trapdoor<span class="head__kind">Opening cheat sheet</span></p>
  <h1 class="head__name">${esc(s.name)}</h1>
  <p class="head__meta"><span class="eco">${esc(s.eco)}</span><span class="dot">·</span><span>${esc(s.sideLine)}</span>${s.honesty ? '<span class="dot">·</span><span class="unsound">Unsound gambit</span>' : ''}${s.advanced ? '<span class="dot">·</span><span>Advanced</span>' : ''}</p>
  ${s.honesty ? `<p class="honesty"><strong>Honest note:</strong> ${esc(s.honesty)}</p>` : ''}
</header>
<section class="main">
  <h2 class="label">Main line <span class="label__count">${Math.ceil(s.main.length / 2)} moves</span></h2>
  <ol class="mainline">${mainRows(s.main)}</ol>
</section>
<section class="plan">
  <h2 class="label">The plan</h2>
  <ul class="ideas">${ideas}</ul>
</section>
<section class="traps">
  <h2 class="label">Key trap${s.traps.length > 1 ? 's' : ''}</h2>
  ${traps}
</section>
<section class="notes" aria-label="Notes">
  <h2 class="label">Notes</h2>
  <div class="notes__lines"></div>
</section>
<footer class="foot">
  <span class="foot__brand">Trapdoor</span>
  <span class="foot__credit">${esc(a.credit)}</span>
</footer>
</main>`;
}
