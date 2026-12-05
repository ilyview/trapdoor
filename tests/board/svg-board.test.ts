import { Chess } from 'chess.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { squareXY } from '../../src/board/geometry';
import { createSvgBoard } from '../../src/board/svg-board';
import type { BoardView, Uci } from '../../src/board/types';
import type { Side } from '../../src/data/types';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const CASTLE = 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1';
const SIZE = 800;

interface Harness {
  el: HTMLElement;
  board: BoardView;
  grid: HTMLElement;
  moves: Uci[];
  side: Side;
}

let mounted: Harness[] = [];

async function mount(fen = START, interactive = true): Promise<Harness> {
  const el = document.createElement('div');
  document.body.append(el);
  const board = createSvgBoard(el);
  const grid = el.querySelector<HTMLElement>('[role="grid"]')!;
  const svg = el.querySelector('svg')!;
  svg.getBoundingClientRect = () =>
    ({ left: 0, top: 0, width: SIZE, height: SIZE, right: SIZE, bottom: SIZE, x: 0, y: 0, toJSON() {} }) as DOMRect;
  const moves: Uci[] = [];
  board.onMove((m) => moves.push(m));
  await board.setPosition(fen);
  board.setInteractive(interactive);
  const h = { el, board, grid, moves, side: 'white' as Side };
  mounted.push(h);
  return h;
}

function centre(sq: string, side: Side) {
  const { x, y } = squareXY(sq, side);
  return { x: (x + 0.5) * (SIZE / 8), y: (y + 0.5) * (SIZE / 8) };
}

function pointer(h: Harness, type: string, x: number, y: number) {
  h.grid.dispatchEvent(
    new PointerEvent(type, { clientX: x, clientY: y, pointerId: 1, button: 0, isPrimary: true, bubbles: true }),
  );
}

function tap(h: Harness, sq: string) {
  const { x, y } = centre(sq, h.side);
  pointer(h, 'pointerdown', x, y);
  pointer(h, 'pointerup', x, y);
}

function drag(h: Harness, from: string, to: string) {
  const a = centre(from, h.side);
  const b = centre(to, h.side);
  pointer(h, 'pointerdown', a.x, a.y);
  pointer(h, 'pointermove', (a.x + b.x) / 2, (a.y + b.y) / 2);
  pointer(h, 'pointermove', b.x, b.y);
  pointer(h, 'pointerup', b.x, b.y);
}

function key(h: Harness, k: string) {
  h.grid.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
}

function pieceOn(h: Harness, sq: string) {
  return h.el.querySelector<SVGGElement>(`.tb-pieces [data-square="${sq}"]`);
}

beforeEach(() => {
  mounted = [];
});

afterEach(() => {
  for (const h of mounted) h.board.destroy();
  document.body.innerHTML = '';
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('rendering', () => {
  it('draws 64 grid cells in 8 rows and 32 piece pictures', async () => {
    const h = await mount();
    expect(h.el.querySelectorAll('[role="row"]')).toHaveLength(8);
    expect(h.el.querySelectorAll('[role="gridcell"]')).toHaveLength(64);
    const images = h.el.querySelectorAll('.tb-pieces image');
    expect(images).toHaveLength(32);
    expect(pieceOn(h, 'g1')?.querySelector('image')?.getAttribute('href')).toMatch(/pieces\/wN\.svg$/);
  });

  it('names every square for assistive tech', async () => {
    const h = await mount();
    expect(h.el.querySelector('#' + h.grid.id + '-e2')?.getAttribute('aria-label')).toBe('e2, white pawn');
    expect(h.el.querySelector('#' + h.grid.id + '-e4')?.getAttribute('aria-label')).toBe('e4, empty');
    expect(h.el.querySelector('#' + h.grid.id + '-g8')?.getAttribute('aria-label')).toBe('g8, black knight');
  });

  it('orientation black puts a1 at the top right and h8 at the bottom left', async () => {
    const h = await mount();
    h.board.setOrientation('black');
    const rows = h.el.querySelectorAll('[role="row"]');
    const first = rows[0].querySelectorAll('[role="gridcell"]');
    const last = rows[7].querySelectorAll('[role="gridcell"]');
    expect(first[7].getAttribute('aria-label')).toMatch(/^a1,/);
    expect(last[0].getAttribute('aria-label')).toMatch(/^h8,/);
    const a1 = first[7];
    expect([a1.getAttribute('x'), a1.getAttribute('y')]).toEqual(['7', '0']);
  });

  it('white orientation puts a8 top left', async () => {
    const h = await mount();
    const first = h.el.querySelectorAll('[role="row"]')[0].querySelectorAll('[role="gridcell"]');
    expect(first[0].getAttribute('aria-label')).toMatch(/^a8,/);
  });

  it('draws arrows above the pieces, never catching pointer events', async () => {
    const h = await mount();
    h.board.setArrows([
      { from: 'g1', to: 'f3' },
      { from: 'd8', to: 'h4', tone: 'threat' },
      { from: 'c2', to: 'c3', tone: 'plan' },
    ]);
    const layer = h.el.querySelector('.tb-arrows')!;
    expect(layer.querySelectorAll('.tb-arrow')).toHaveLength(3);
    expect(layer.querySelector('.tb-arrow--threat')).not.toBeNull();
    expect(layer.querySelector('.tb-arrow--plan')).not.toBeNull();
    const order = [...h.el.querySelector('svg')!.children].map((c) => c.getAttribute('class') ?? '');
    expect(order.findIndex((c) => c.includes('tb-arrows'))).toBeGreaterThan(order.findIndex((c) => c.includes('tb-pieces')));
    h.board.setArrows([]);
    expect(layer.querySelectorAll('.tb-arrow')).toHaveLength(0);
  });

  it('hint highlight dims the board and rings the square; null clears it', async () => {
    const h = await mount();
    const root = h.el.querySelector('.tb-board')!;
    h.board.setHighlight('c2', 'hint');
    expect(root.classList.contains('tb-board--lights-out')).toBe(true);
    expect(h.el.querySelector('.tb-ring')?.getAttribute('data-square')).toBe('c2');
    h.board.setHighlight(null);
    expect(root.classList.contains('tb-board--lights-out')).toBe(false);
  });

  it('error flashes a ring that removes itself', async () => {
    vi.useFakeTimers();
    const h = await mount();
    h.board.setHighlight('e4', 'error');
    expect(h.el.querySelector('.tb-flash--error')).not.toBeNull();
    vi.advanceTimersByTime(1000);
    expect(h.el.querySelector('.tb-flash--error')).toBeNull();
  });

  it('setPosition clears in-flight flashes', async () => {
    const h = await mount();
    h.board.setHighlight('e4', 'error');
    h.board.setHighlight('d4', 'ok');
    expect(h.el.querySelectorAll('.tb-flash')).toHaveLength(2);
    await h.board.setPosition(START);
    expect(h.el.querySelectorAll('.tb-flash')).toHaveLength(0);
  });

  it('setPosition after destroy is a harmless no-op, even with a bad FEN', async () => {
    const h = await mount();
    h.board.destroy();
    mounted = [];
    await expect(h.board.setPosition('not a fen')).resolves.toBeUndefined();
  });

  it('destroy removes the DOM', async () => {
    const h = await mount();
    h.board.destroy();
    mounted = [];
    expect(h.el.children).toHaveLength(0);
  });
});

describe('tap input', () => {
  it('tap e2 then e4 emits e2e4', async () => {
    const h = await mount();
    tap(h, 'e2');
    expect(h.el.querySelectorAll('.tb-target').length).toBe(2);
    tap(h, 'e4');
    expect(h.moves).toEqual([{ from: 'e2', to: 'e4' }]);
  });

  it('keeps the piece on the target until the caller answers', async () => {
    const h = await mount();
    tap(h, 'e2');
    tap(h, 'e4');
    expect(pieceOn(h, 'e4')).not.toBeNull();
    expect(pieceOn(h, 'e2')).toBeNull();
    await h.board.setPosition(START);
    expect(pieceOn(h, 'e2')).not.toBeNull();
    expect(pieceOn(h, 'e4')).toBeNull();
  });

  it('ignores input after emitting until the caller answers', async () => {
    const h = await mount();
    tap(h, 'e2');
    tap(h, 'e4');
    tap(h, 'g1');
    tap(h, 'f3');
    expect(h.moves).toEqual([{ from: 'e2', to: 'e4' }]);
  });

  it('setInteractive(true) clears pending and snaps back to the last setPosition FEN without emitting', async () => {
    const h = await mount();
    tap(h, 'e2');
    tap(h, 'e4');
    expect(pieceOn(h, 'e4')).not.toBeNull();
    h.board.setInteractive(true);
    expect(pieceOn(h, 'e2')).not.toBeNull();
    expect(pieceOn(h, 'e4')).toBeNull();
    expect(h.moves).toHaveLength(1);
    tap(h, 'g1');
    tap(h, 'f3');
    expect(h.moves).toEqual([
      { from: 'e2', to: 'e4' },
      { from: 'g1', to: 'f3' },
    ]);
  });

  it('an illegal target emits nothing', async () => {
    const h = await mount();
    tap(h, 'e2');
    tap(h, 'e5');
    tap(h, 'g1');
    tap(h, 'g3');
    expect(h.moves).toEqual([]);
  });

  it('tapping another own piece switches the selection', async () => {
    const h = await mount();
    tap(h, 'e2');
    tap(h, 'g1');
    tap(h, 'f3');
    expect(h.moves).toEqual([{ from: 'g1', to: 'f3' }]);
  });

  it('opponent pieces cannot be selected', async () => {
    const h = await mount();
    tap(h, 'e7');
    tap(h, 'e5');
    expect(h.moves).toEqual([]);
  });

  it('setInteractive(false) blocks input', async () => {
    const h = await mount(START, false);
    tap(h, 'e2');
    tap(h, 'e4');
    drag(h, 'g1', 'f3');
    key(h, 'Enter');
    key(h, 'ArrowUp');
    key(h, 'ArrowUp');
    key(h, 'Enter');
    expect(h.moves).toEqual([]);
  });
});

describe('castling', () => {
  it('king e1 to g1 emits castling', async () => {
    const h = await mount(CASTLE);
    tap(h, 'e1');
    tap(h, 'g1');
    expect(h.moves).toEqual([{ from: 'e1', to: 'g1' }]);
  });

  it('tap king then rook h1 is mapped to g1', async () => {
    const h = await mount(CASTLE);
    tap(h, 'e1');
    tap(h, 'h1');
    expect(h.moves).toEqual([{ from: 'e1', to: 'g1' }]);
  });

  it('tap king then rook a1 is mapped to c1', async () => {
    const h = await mount(CASTLE);
    tap(h, 'e1');
    tap(h, 'a1');
    expect(h.moves).toEqual([{ from: 'e1', to: 'c1' }]);
  });

  it('black: king then rook a8 is mapped to c8', async () => {
    const h = await mount(CASTLE.replace(' w ', ' b '));
    tap(h, 'e8');
    tap(h, 'a8');
    expect(h.moves).toEqual([{ from: 'e8', to: 'c8' }]);
  });

  it('king then rook selects the rook when castling is not legal', async () => {
    const h = await mount('r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w - - 0 1');
    tap(h, 'e1');
    tap(h, 'h1');
    expect(h.moves).toEqual([]);
    tap(h, 'g1');
    expect(h.moves).toEqual([{ from: 'h1', to: 'g1' }]);
  });
});

describe('drag input', () => {
  it('drag via pointerdown/move/up emits the move', async () => {
    const h = await mount();
    drag(h, 'g1', 'f3');
    expect(h.moves).toEqual([{ from: 'g1', to: 'f3' }]);
    expect(pieceOn(h, 'f3')).not.toBeNull();
  });

  it('a drop on an illegal square returns the piece', async () => {
    const h = await mount();
    drag(h, 'g1', 'g3');
    expect(h.moves).toEqual([]);
    expect(pieceOn(h, 'g1')).not.toBeNull();
    expect(pieceOn(h, 'g1')!.classList.contains('tb-piece--dragging')).toBe(false);
  });

  it('a drop on the same square emits nothing', async () => {
    const h = await mount();
    drag(h, 'e2', 'e2');
    expect(h.moves).toEqual([]);
  });

  it('drags the king two squares to castle', async () => {
    const h = await mount(CASTLE);
    drag(h, 'e1', 'g1');
    expect(h.moves).toEqual([{ from: 'e1', to: 'g1' }]);
  });

  it('respects black orientation', async () => {
    const h = await mount(START.replace(' w ', ' b '));
    h.board.setOrientation('black');
    h.side = 'black';
    drag(h, 'g8', 'f6');
    expect(h.moves).toEqual([{ from: 'g8', to: 'f6' }]);
  });
});

describe('promotion', () => {
  const PROMO = '8/4P3/8/8/8/8/k7/4K3 w - - 0 1';

  it('opens a chooser with 4 options and choosing n emits promotion n', async () => {
    const h = await mount(PROMO);
    tap(h, 'e7');
    tap(h, 'e8');
    expect(h.moves).toEqual([]);
    const options = h.el.querySelectorAll<HTMLButtonElement>('.tb-promo button');
    expect(options).toHaveLength(4);
    expect([...options].map((b) => b.dataset.piece)).toEqual(['q', 'n', 'r', 'b']);
    options[1].click();
    expect(h.moves).toEqual([{ from: 'e7', to: 'e8', promotion: 'n' }]);
    expect(h.el.querySelector('.tb-promo')).toBeNull();
  });

  it("handles Albin's Lasker trap underpromotion fxg1=N+", async () => {
    const c = new Chess();
    for (const m of ['d4', 'd5', 'c4', 'e5', 'dxe5', 'd4', 'e3', 'Bb4+', 'Bd2', 'dxe3', 'Bxb4', 'exf2+', 'Ke2']) c.move(m);
    const h = await mount(c.fen());
    h.board.setOrientation('black');
    h.side = 'black';
    drag(h, 'f2', 'g1');
    h.el.querySelector<HTMLButtonElement>('.tb-promo button[data-piece="n"]')!.click();
    expect(h.moves).toEqual([{ from: 'f2', to: 'g1', promotion: 'n' }]);
  });

  it('ignores the ghost click of the tap that opened it (touch)', async () => {
    const h = await mount(PROMO);
    tap(h, 'e7');
    tap(h, 'e8');
    const queen = h.el.querySelector<HTMLButtonElement>('.tb-promo button[data-piece="q"]')!;
    // The tap's own click lands on the option under the finger: no press started there.
    queen.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    expect(h.moves).toEqual([]);
    expect(h.el.querySelector('.tb-promo')).not.toBeNull();
    // A real press on an option chooses it.
    const knight = h.el.querySelector<HTMLButtonElement>('.tb-promo button[data-piece="n"]')!;
    knight.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    knight.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    expect(h.moves).toEqual([{ from: 'e7', to: 'e8', promotion: 'n' }]);
  });

  it('Escape cancels without emitting', async () => {
    const h = await mount(PROMO);
    tap(h, 'e7');
    tap(h, 'e8');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(h.el.querySelector('.tb-promo')).toBeNull();
    expect(h.moves).toEqual([]);
    expect(pieceOn(h, 'e7')).not.toBeNull();
  });

  it('a tap outside the chooser cancels without emitting', async () => {
    const h = await mount(PROMO);
    tap(h, 'e7');
    tap(h, 'e8');
    h.el.querySelector<HTMLElement>('.tb-promo')!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    expect(h.el.querySelector('.tb-promo')).toBeNull();
    expect(h.moves).toEqual([]);
  });
});

describe('keyboard', () => {
  it('arrow keys plus Enter twice emits a move', async () => {
    const h = await mount();
    h.grid.focus();
    key(h, 'Enter');
    key(h, 'ArrowUp');
    key(h, 'ArrowUp');
    key(h, 'Enter');
    expect(h.moves).toEqual([{ from: 'e2', to: 'e4' }]);
  });

  it('moves the cursor relative to orientation and updates the active descendant', async () => {
    const h = await mount(START.replace(' w ', ' b '));
    h.board.setOrientation('black');
    h.grid.focus();
    expect(h.grid.getAttribute('aria-activedescendant')).toBe(h.grid.id + '-e7');
    key(h, 'ArrowRight');
    expect(h.grid.getAttribute('aria-activedescendant')).toBe(h.grid.id + '-d7');
    key(h, ' ');
    key(h, 'ArrowUp');
    key(h, 'ArrowUp');
    key(h, ' ');
    expect(h.moves).toEqual([{ from: 'd7', to: 'd5' }]);
  });

  it('Escape cancels the selection', async () => {
    const h = await mount();
    key(h, 'Enter');
    key(h, 'Escape');
    key(h, 'ArrowUp');
    key(h, 'ArrowUp');
    key(h, 'Enter');
    expect(h.moves).toEqual([]);
  });

  it('leaves keys alone while not interactive, so the screen can step with them', async () => {
    const h = await mount(START, false);
    h.grid.focus();
    const before = h.grid.getAttribute('aria-activedescendant');
    const e = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true });
    h.grid.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(false);
    expect(h.grid.getAttribute('aria-activedescendant')).toBe(before);
  });

  it('exposes the shown position as data-fen', async () => {
    const h = await mount();
    const root = h.el.querySelector<HTMLElement>('.tb-board')!;
    expect(root.dataset.fen).toBe(START);
    const c = new Chess();
    c.move('e4');
    await h.board.setPosition(c.fen());
    expect(root.dataset.fen).toBe(c.fen());
  });

  it('announces the selected piece and the last move', async () => {
    const h = await mount();
    const live = h.el.querySelector('[aria-live]')!;
    key(h, 'Enter');
    expect(live.textContent).toMatch(/white pawn on e2/i);
    const c = new Chess();
    c.move('e4');
    await h.board.setPosition(c.fen(), { lastMove: ['e2', 'e4'] });
    expect(live.textContent).toMatch(/white pawn e2 to e4/i);
  });
});

describe('animation', () => {
  function mockReducedMotion(reduce: boolean) {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (q: string) =>
        ({
          matches: reduce && q.includes('reduce'),
          media: q,
          onchange: null,
          addEventListener() {},
          removeEventListener() {},
          addListener() {},
          removeListener() {},
          dispatchEvent: () => false,
        }) as MediaQueryList,
    );
  }

  it('with reduced motion setPosition resolves immediately, without a transition', async () => {
    mockReducedMotion(true);
    const h = await mount();
    vi.useFakeTimers();
    const c = new Chess();
    c.move('e4');
    let done = false;
    void h.board.setPosition(c.fen(), { lastMove: ['e2', 'e4'], animate: true }).then(() => (done = true));
    await Promise.resolve();
    await Promise.resolve();
    expect(done).toBe(true);
    expect(h.el.querySelector('.tb-board--animating')).toBeNull();
    expect(pieceOn(h, 'e4')).not.toBeNull();
  });

  it('otherwise slides the piece and resolves when the animation ends', async () => {
    mockReducedMotion(false);
    const h = await mount();
    vi.useFakeTimers();
    const before = pieceOn(h, 'g1');
    const c = new Chess();
    c.move('Nf3');
    let done = false;
    void h.board.setPosition(c.fen(), { lastMove: ['g1', 'f3'], animate: true }).then(() => (done = true));
    expect(h.el.querySelector('.tb-board--animating')).not.toBeNull();
    expect(pieceOn(h, 'f3')).toBe(before);
    await vi.advanceTimersByTimeAsync(100);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(400);
    expect(done).toBe(true);
    expect(h.el.querySelector('.tb-board--animating')).toBeNull();
  });

  it('keeps a re-moved piece shadowless until its latest slide lands', async () => {
    mockReducedMotion(false);
    const h = await mount();
    vi.useFakeTimers();
    const knight = pieceOn(h, 'g1')!;
    const c = new Chess();
    c.move('Nf3');
    void h.board.setPosition(c.fen(), { lastMove: ['g1', 'f3'], animate: true });
    expect(knight.classList.contains('tb-piece--moving')).toBe(true);
    await vi.advanceTimersByTimeAsync(200);
    c.move('e5');
    c.move('Ng5');
    void h.board.setPosition(c.fen(), { lastMove: ['f3', 'g5'], animate: true });
    // The first slide's timer fires here; it must not restore the shadow mid-slide.
    await vi.advanceTimersByTimeAsync(150);
    expect(knight.classList.contains('tb-piece--moving')).toBe(true);
    await vi.advanceTimersByTimeAsync(200);
    expect(knight.classList.contains('tb-piece--moving')).toBe(false);
  });

  it('an instant setPosition keeps every unchanged piece node and moves the one that moved', async () => {
    mockReducedMotion(true);
    const h = await mount();
    const before = new Map([...h.el.querySelectorAll<SVGGElement>('.tb-piece')].map((g) => [g.dataset.square!, g]));
    const imgs = [...h.el.querySelectorAll('.tb-piece__img')];
    const c = new Chess();
    c.move('Nf3');
    await h.board.setPosition(c.fen(), { lastMove: ['g1', 'f3'], animate: true });
    for (const [sq, g] of before) if (sq !== 'g1') expect(pieceOn(h, sq)).toBe(g);
    // The knight keeps its node (and its already-decoded image): no new image is created.
    expect(pieceOn(h, 'f3')).toBe(before.get('g1'));
    expect(pieceOn(h, 'g1')).toBeNull();
    expect([...h.el.querySelectorAll('.tb-piece__img')]).toEqual(imgs);
    // A restore to the start (instant, not animated) is diffed the same way.
    await h.board.setPosition(START);
    for (const [sq, g] of before) expect(pieceOn(h, sq)).toBe(g);
    expect(h.el.querySelectorAll('.tb-piece')).toHaveLength(32);
  });

  it('an instant capture removes the taken piece and keeps the rest', async () => {
    mockReducedMotion(true);
    const cap = new Chess('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1');
    const h = await mount(cap.fen());
    const pawn = pieceOn(h, 'e4');
    const king = pieceOn(h, 'e1');
    cap.move('exd5');
    await h.board.setPosition(cap.fen(), { animate: true });
    expect(pieceOn(h, 'd5')).toBe(pawn);
    expect(pieceOn(h, 'e1')).toBe(king);
    expect(h.el.querySelectorAll('.tb-piece')).toHaveLength(3);
  });

  it('slides the rook when castling and fades captured pieces', async () => {
    mockReducedMotion(false);
    const h = await mount(CASTLE);
    const rook = pieceOn(h, 'h1');
    const c = new Chess(CASTLE);
    c.move('O-O');
    const p = h.board.setPosition(c.fen(), { animate: true });
    expect(pieceOn(h, 'f1')).toBe(rook);
    await p;
    const cap = new Chess('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1');
    await h.board.setPosition(cap.fen());
    const victim = pieceOn(h, 'd5')!;
    cap.move('exd5');
    const q = h.board.setPosition(cap.fen(), { animate: true });
    expect(victim.classList.contains('tb-piece--captured')).toBe(true);
    expect(pieceOn(h, 'd5')?.dataset.piece).toBe('wP');
    await q;
    expect(victim.isConnected).toBe(false);
  });
});
