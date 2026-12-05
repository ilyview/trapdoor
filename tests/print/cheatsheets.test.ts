import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { expandLine, fenAfter } from '../../src/data/expand';
import { ALL_OPENINGS } from '../../src/data/openings';
import {
  KEY_PLIES,
  MAX_IDEAS,
  MAX_TRAPS,
  buildSheet,
  cell,
  diagramSvg,
  figurine,
  piecesCredit,
  piecesOf,
  sheetHtml,
} from '../../src/print/cheatsheet';
import { walk } from '../../src/screens/explore';
import { trapPlies } from '../../src/screens/traps';

/** The printable cheat sheets: the data model behind `npm run sheets` (the PDF render itself is a script). */

const credits = readFileSync(resolve(__dirname, '../../CREDITS.md'), 'utf8');

describe('figurine notation', () => {
  it.each([
    ['e4', 'e4'],
    ['Nf3', '♘f3'],
    ['Nxe5', '♘xe5'],
    ['exd5', 'exd5'],
    ['Bxf7+', '♗xf7+'],
    ['Qxh8#', '♕xh8#'],
    ['Rxe4', '♖xe4'],
    ['Kh1', '♔h1'],
    ['Nbd7', '♘bd7'],
    ['O-O', 'O-O'],
    ['O-O-O', 'O-O-O'],
    ['fxg1=N+', 'fxg1=♘+'],
    ['e8=Q', 'e8=♕'],
  ])('%s → %s', (san, want) => {
    expect(figurine(san)).toBe(want);
  });
});

describe.each(ALL_OPENINGS.map((o) => [o.id, o] as const))('%s sheet', (_id, o) => {
  const sheet = buildSheet(o);
  const main = expandLine(o, o.main.id);

  it('shows the whole main line, in figurines, with its glyphs', () => {
    expect(sheet.main).toHaveLength(o.main.moves.length);
    expect(sheet.main.map((m) => m.text)).toEqual(main.map((p) => figurine(p.san) + (p.glyph ?? '')));
    expect(sheet.main.map((m) => m.ply)).toEqual(main.map((_, i) => i));
  });

  it('says which side you play, and carries the honesty note verbatim', () => {
    expect(sheet.sideLine).toBe(o.side === 'white' ? 'You play White' : 'You play Black');
    expect(sheet.honesty).toBe(o.honesty ?? null);
  });

  it('prints 1–2 key ideas, verbatim from the player’s own main-line moves', () => {
    expect(sheet.ideas.length).toBeGreaterThanOrEqual(1);
    expect(sheet.ideas.length).toBeLessThanOrEqual(MAX_IDEAS);
    const own = o.side === 'white' ? 0 : 1;
    for (const d of sheet.ideas) {
      expect(d.ply % 2).toBe(own);
      expect(d.text).toBe(main[d.ply].idea);
    }
    for (const i of KEY_PLIES[o.id] ?? []) {
      expect(i % 2).toBe(own);
      expect(i).toBeLessThan(main.length);
    }
  });

  it('shows only traps that exist, with their own name and caption', () => {
    expect(sheet.traps.length).toBe(Math.min(o.traps.length, MAX_TRAPS));
    for (const t of sheet.traps) {
      const real = o.traps.find((x) => x.id === t.id);
      expect(real).toBeDefined();
      expect(t.name).toBe(real!.name);
      expect(t.caption).toBe(real!.caption);
      expect(t.punchlinePly).toBe(real!.punchlinePly);
      expect(t.moves).toHaveLength(real!.punchlinePly + 1);
    }
  });

  it('draws each trap at the punchline position the app computes', () => {
    for (const t of sheet.traps) {
      const real = o.traps.find((x) => x.id === t.id)!;
      const p = real.punchlinePly;
      const path = walk(trapPlies(real)); // as the Gambit Room thumbnails do
      expect(t.fen).toBe(path.fens[p + 1]);
      expect(t.fen).toBe(fenAfter(real.moves, p + 1));
      expect([t.from, t.to]).toEqual(path.moves[p]);
      expect(t.punchline).toContain(figurine(real.moves[p].san));

      const svg = diagramSvg(t, o.side, (code) => `pieces/${code}.svg`);
      expect(svg).toContain(`data-fen="${t.fen}"`);
      expect(svg.match(/<image /g)).toHaveLength(piecesOf(t.fen).length);
      const c = cell(t.to, o.side);
      expect(svg).toContain(`<rect x="${c.x + 0.05}" y="${c.y + 0.05}"`); // the ring on the punchline square
    }
  });

  it('renders the sheet with its name, ECO, traps and the pieces credit', () => {
    const html = sheetHtml(sheet, { piece: (c) => `${c}.svg`, credit: piecesCredit(credits) });
    expect(html).toContain(o.eco);
    expect(html).toContain(o.name);
    for (const t of sheet.traps) expect(html).toContain(`data-trap="${t.id}"`);
    expect(html).toContain('sadsnake1');
  });
});

it('takes the pieces credit from CREDITS.md', () => {
  const credit = piecesCredit(credits);
  expect(credit).toContain('Cardinal piece set by sadsnake1');
  expect(credit).toContain('CC BY-NC-SA 4.0');
  expect(credit).toContain('https://creativecommons.org/licenses/by-nc-sa/4.0/');
});

it('orients the diagram for the player: a1 is bottom-left for White, top-right for Black', () => {
  expect(cell('a1', 'white')).toEqual({ x: 0, y: 7 });
  expect(cell('a1', 'black')).toEqual({ x: 7, y: 0 });
});
