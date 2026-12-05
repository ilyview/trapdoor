import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BoardView, CameraApi, CameraPreset, HighlightTone } from '../../src/board/types';
import { fenAfter } from '../../src/data/expand';
import { ALL_OPENINGS } from '../../src/data/openings';
import { albin } from '../../src/data/openings/albin';
import { caroKann } from '../../src/data/openings/caro-kann';
import { mount, plyMoveNumber, trapLabel, trapMistake, trapTag } from '../../src/screens/traps';
import { makeCtx } from '../helpers/ctx';

const gl = vi.hoisted(() => ({ ok: false }));
vi.mock('../../src/board3d/webgl', async (orig) => ({
  ...(await orig<typeof import('../../src/board3d/webgl')>()),
  canUseWebGL: () => gl.ok,
}));

/** A stand-in for the 3D board (WebGL does not run in happy-dom). */
interface Fake3d extends BoardView {
  camera: CameraApi;
  shots: CameraPreset[];
  fen: string | null;
  hint: string | null;
  accent: 'gold' | 'trap';
  destroyed: boolean;
  setAccent(t: 'gold' | 'trap'): void;
}
const three = vi.hoisted(() => ({
  mode: 'ok' as 'ok' | 'fail',
  boards: [] as unknown[],
  /** When set, setPosition to this FEN stays pending until `land()` is called. */
  holdFen: null as string | null,
  land: null as null | (() => void),
}));
vi.mock('../../src/board3d/three-board', () => ({
  createThreeBoard: async (host: HTMLElement) => {
    if (three.mode === 'fail') throw new Error('no WebGL renderer');
    const root = document.createElement('div');
    root.className = 'tb3-board';
    host.append(root);
    const b: Fake3d = {
      shots: [],
      fen: null,
      hint: null,
      accent: 'gold',
      destroyed: false,
      camera: {
        goTo: async (p) => {
          b.shots.push(p);
        },
      },
      setPosition(fen) {
        b.fen = fen;
        root.dataset.fen = fen;
        if (fen !== three.holdFen) return Promise.resolve();
        return new Promise<void>((resolve) => (three.land = resolve));
      },
      setArrows() {},
      setHighlight(sq: string | null, tone: HighlightTone = 'hint') {
        if (sq === null || tone === 'ok') b.hint = null;
        else if (tone === 'hint') b.hint = sq;
      },
      setAccent(t) {
        b.accent = t;
      },
      setOrientation() {},
      setInteractive() {},
      onMove() {},
      destroy() {
        b.destroyed = true;
        root.remove();
      },
    };
    three.boards.push(b);
    return b;
  },
}));

let reduce = true;
let cleanup: (() => void)[] = [];

beforeEach(() => {
  gl.ok = false;
  reduce = true;
  three.mode = 'ok';
  three.boards = [];
  three.holdFen = null;
  three.land = null;
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (q: string) =>
      ({
        matches: q.includes('reduce') && reduce,
        media: q,
        onchange: null,
        addEventListener() {},
        removeEventListener() {},
        addListener() {},
        removeListener() {},
        dispatchEvent: () => false,
      }) as MediaQueryList,
  );
});

afterEach(() => {
  for (const c of cleanup) c();
  cleanup = [];
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function mountTraps(params: { openingId?: string; trapId?: string }) {
  const el = document.createElement('div');
  document.body.append(el);
  const unmount = mount(el, params, makeCtx());
  cleanup.push(unmount);
  return { el, unmount };
}

const settle = async (turns = 8) => {
  for (let i = 0; i < turns; i++) await new Promise((r) => setTimeout(r, 0));
};

const lasker = albin.traps[0];
const P = lasker.punchlinePly;
const noteShown = (el: HTMLElement) => !el.querySelector<HTMLElement>('.traps__note')!.hidden;
const total = ALL_OPENINGS.reduce((n, o) => n + o.traps.length, 0);

describe('helpers', () => {
  it('names the move, the tag, the label and the mistake', () => {
    expect(plyMoveNumber(13)).toBe(7);
    expect(trapTag(lasker)).toBe('For you');
    expect(trapTag(caroKann.traps[0])).toBe('Against you');
    expect(trapLabel(albin, lasker)).toBe("D09 · Queen's Gambit Declined · Trap");
    expect(trapMistake(lasker)).toBe(10);
  });
});

describe('Gambit Room: the gallery', () => {
  it('lists every trap, grouped by opening in list order, with tag, move and teaser', () => {
    const { el } = mountTraps({});
    const cards = el.querySelectorAll<HTMLAnchorElement>('.tcard');
    expect(cards).toHaveLength(total);
    // The heading speaks for itself: no "Gambit Room" kicker above it.
    expect(el.querySelector('.tgal__label')).toBeNull();
    expect(el.querySelector('.tgal__head')!.textContent).not.toMatch(/^Gambit Room/);
    const groups = [...el.querySelectorAll<HTMLElement>('.tgroup')].map((g) => g.dataset.opening);
    expect(groups).toEqual(ALL_OPENINGS.filter((o) => o.traps.length).map((o) => o.id));
    const card = el.querySelector<HTMLAnchorElement>('.tcard[data-trap="lasker"]')!;
    expect(card.getAttribute('href')).toBe('#/traps/albin/lasker');
    expect(card.querySelector('.tcard__name')!.textContent).toBe('Lasker Trap');
    expect(card.querySelector('.tcard__opening')!.textContent).toBe('Albin Countergambit');
    expect(card.querySelector('.tcard__tag')!.textContent).toBe('For you');
    expect(card.querySelector('.tcard__when')!.textContent).toBe('Move 7');
    expect(card.querySelector('.tcard__teaser')!.textContent).toBe(lasker.caption);
    const against = el.querySelector('.tcard[data-trap="smothered-d6"] .tcard__tag')!;
    expect(against.textContent).toBe('Against you');
    expect(against.classList.contains('tcard__tag--against')).toBe(true);
    // Each card carries a still of the punchline position.
    expect(card.querySelector<SVGElement>('.tthumb')!.dataset.fen).toBe(fenAfter(lasker.moves, P + 1));
    expect(card.querySelectorAll('.tthumb image').length).toBeGreaterThan(20);
  });

  it('#/traps/:openingId marks that opening', () => {
    const { el } = mountTraps({ openingId: 'albin' });
    expect(el.querySelectorAll('.tcard')).toHaveLength(total);
    expect([...el.querySelectorAll<HTMLElement>('.tgroup.is-current')].map((g) => g.dataset.opening)).toEqual(['albin']);
  });

  it('an unknown opening or trap says so', () => {
    expect(mountTraps({ openingId: 'nope' }).el.textContent).toContain('There is no opening called “nope”');
    const { el } = mountTraps({ openingId: 'albin', trapId: 'nope' });
    expect(el.querySelector('h1')!.textContent).toBe('Trap not found');
    expect(el.querySelector('a[href="#/traps/albin"]')).not.toBeNull();
  });
});

describe('Gambit Room: the theatre without WebGL (2D step-through)', () => {
  it('starts at the start position on the 2D board, facing the opening side', () => {
    const { el } = mountTraps({ openingId: 'albin', trapId: 'lasker' });
    const root = el.querySelector<HTMLElement>('.traps')!;
    expect(root.dataset.mode).toBe('2d');
    expect(root.dataset.n).toBe('0');
    expect(el.querySelector('.tb-board')).not.toBeNull();
    expect(el.querySelector('.tb3-board')).toBeNull();
    expect(el.querySelector('h1')!.textContent).toBe('Lasker Trap');
    expect(el.querySelector('.traps__label')!.textContent).toBe("D09 · Queen's Gambit Declined · Trap");
    expect(el.querySelector<HTMLButtonElement>('.traps__back')!.disabled).toBe(true);
    expect(el.querySelector<HTMLElement>('.traps__note')!.hidden).toBe(true);
    expect(el.querySelector('.traps__view-note')!.textContent).toBe('3D needs WebGL — 2D board is active');
    // Reduced motion: no autoplay and no Play, only a way back to the start.
    expect(el.querySelector('.traps__replay')!.textContent).toBe('Start over');
    expect(three.boards).toHaveLength(0);
  });

  it('Next steps one ply; at the punchline the stage goes dark and the caption shows', () => {
    const { el } = mountTraps({ openingId: 'albin', trapId: 'lasker' });
    const root = el.querySelector<HTMLElement>('.traps')!;
    const next = el.querySelector<HTMLButtonElement>('.traps__next')!;
    next.click();
    expect(root.dataset.n).toBe('1');
    expect(el.querySelector('.traps__move')!.textContent).toBe('1. d4');
    expect(el.querySelector('.tb-board')!.getAttribute('data-fen')).toBe(fenAfter(lasker.moves, 1));
    for (let i = 1; i < P - 2; i++) next.click();
    // The blunder's ply says so in its sentence (6. Bxb4??).
    expect(el.querySelector('.traps__move')!.textContent).toBe('6. Bxb4??');
    expect(el.querySelector('.traps__text')!.textContent).toMatch(/^The mistake: /);
    for (let i = P - 2; i < P; i++) next.click();
    expect(root.dataset.n).toBe(String(P));
    expect(root.classList.contains('traps--dark')).toBe(false);
    expect(el.querySelector<HTMLElement>('.traps__note')!.hidden).toBe(true);
    next.click();
    expect(root.dataset.n).toBe(String(P + 1));
    expect(root.dataset.state).toBe('done');
    expect(root.classList.contains('traps--dark')).toBe(true);
    expect(el.querySelector('.tb-board')!.getAttribute('data-fen')).toBe(fenAfter(lasker.moves, P + 1));
    // No kicker above the move: the red note carries the moment.
    expect(el.querySelector('.traps__kicker')).toBeNull();
    expect(el.querySelector('.traps__move')!.textContent).toBe('7… fxg1=N+');
    const note = el.querySelector<HTMLElement>('.traps__note')!;
    expect(note.hidden).toBe(false);
    expect(note.querySelector('.traps__caption')!.textContent).toBe(lasker.caption);
    expect(note.querySelector('.traps__note-title')!.textContent).toBe('Where White went wrong: 6. Bxb4??');
    // Lights out on the square that springs it, and a second pool on the checked king (e2).
    expect(el.querySelector('.tb-board--lights-out')).not.toBeNull();
    expect(el.querySelector('.tb-ring')!.getAttribute('data-square')).toBe('g1');
    expect(el.querySelector<HTMLElement>('.tb-board')!.dataset.focus).toBe('e2');
    expect(el.querySelectorAll('.tb-glow.is-on')).toHaveLength(2);
    expect(next.disabled).toBe(true);
    expect(el.querySelector('.mv.is-current')!.textContent).toBe('fxg1=N+');
    // Back brings the lights back up.
    el.querySelector<HTMLButtonElement>('.traps__back')!.click();
    expect(root.classList.contains('traps--dark')).toBe(false);
    expect(el.querySelector('.tb-board--lights-out')).toBeNull();
    expect(el.querySelector<HTMLElement>('.tb-board')!.dataset.focus).toBeUndefined();
  });

  it('reveals the moves as they are played and jumps from the list', () => {
    const { el } = mountTraps({ openingId: 'albin', trapId: 'lasker' });
    const visible = () => [...el.querySelectorAll<HTMLElement>('.traps .mv')].filter((b) => !b.hidden).length;
    expect(visible()).toBe(0);
    for (let i = 0; i < 4; i++) el.querySelector<HTMLButtonElement>('.traps__next')!.click();
    expect(visible()).toBe(4);
    el.querySelector<HTMLButtonElement>('.mv[data-n="2"]')!.click();
    expect(el.querySelector<HTMLElement>('.traps')!.dataset.n).toBe('2');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'End' }));
    expect(el.querySelector<HTMLElement>('.traps')!.dataset.n).toBe(String(P + 1));
    el.querySelector<HTMLButtonElement>('.traps__replay')!.click();
    expect(el.querySelector<HTMLElement>('.traps')!.dataset.n).toBe('0');
  });

  it('“Drill this trap” and “Back to gallery” link to the right routes', () => {
    const { el } = mountTraps({ openingId: 'albin', trapId: 'lasker' });
    expect(el.querySelector('.traps__drill')!.getAttribute('href')).toBe('#/drill/albin/trap-lasker');
    expect(el.querySelector('.traps__gallery')!.getAttribute('href')).toBe('#/traps/albin');
    expect(el.querySelector('.traps__gallery')!.textContent).toContain('Back to gallery');
  });

  it('a trap against you offers “Drill the main line”, never “Drill this trap” (I3)', () => {
    const cases = [
      { openingId: 'caro-kann', trapId: 'smothered-d6' },
      { openingId: 'ruy-lopez', trapId: 'noahs-ark' },
    ];
    for (const c of cases) {
      const o = ALL_OPENINGS.find((x) => x.id === c.openingId)!;
      expect(o.traps.find((t) => t.id === c.trapId)!.side).toBe('against');
      const { el } = mountTraps(c);
      const link = el.querySelector<HTMLAnchorElement>('.traps__drill')!;
      expect(link.textContent).toContain('Drill the main line');
      expect(link.textContent).not.toContain('Drill this trap');
      expect(link.getAttribute('href')).toBe(`#/drill/${c.openingId}/main`);
      expect(el.querySelector(`a[href*="trap-${c.trapId}"]`)).toBeNull();
    }
  });

  it('frames a trap against you as a warning', () => {
    const t = caroKann.traps[0];
    const { el } = mountTraps({ openingId: 'caro-kann', trapId: t.id });
    expect(el.querySelector('.traps__tag')!.textContent).toBe('Against you');
    expect(el.querySelector('.traps__text')!.textContent).toContain('A trap set against you');
    expect(el.querySelector('.traps__text')!.textContent).toContain('you play Black');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'End' }));
    // "Watch out" moved from the kicker into the red note's heading.
    expect(el.querySelector('.traps__note-title')!.textContent).toBe('Watch out. Where you go wrong: 5… Ngf6??');
  });

  it('keys do not step the theatre while a dialog is open (M1)', () => {
    const { el } = mountTraps({ openingId: 'albin', trapId: 'lasker' });
    const n = () => el.querySelector<HTMLElement>('.traps')!.dataset.n;
    const dlg = document.createElement('dialog');
    document.body.append(dlg);
    dlg.showModal();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'End' }));
    expect(n()).toBe('0');
    dlg.close();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    expect(n()).toBe('1');
  });

  it('unmount removes the screen, its board and its key listener', () => {
    const { el, unmount } = mountTraps({ openingId: 'albin', trapId: 'lasker' });
    unmount();
    cleanup = [];
    expect(el.querySelector('.traps')).toBeNull();
    expect(el.querySelector('.tb-board')).toBeNull();
    expect(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))).not.toThrow();
  });
});

describe('Gambit Room: the 2D theatre with motion (no WebGL)', () => {
  it('Play runs the beats on the 2D board and lands on the punchline with the caption', async () => {
    reduce = false;
    vi.useFakeTimers();
    const { el } = mountTraps({ openingId: 'albin', trapId: 'lasker' });
    const root = el.querySelector<HTMLElement>('.traps')!;
    const play = el.querySelector<HTMLButtonElement>('.traps__replay')!;
    expect(play.textContent).toBe('Play');
    expect(root.dataset.state).toBe('idle');
    play.click();
    expect(root.dataset.state).toBe('playing');
    await vi.advanceTimersByTimeAsync(3_000);
    expect(Number(root.dataset.n)).toBeGreaterThan(0);
    expect(noteShown(el)).toBe(false);
    await vi.advanceTimersByTimeAsync(15_000);
    expect(root.dataset.state).toBe('done');
    expect(root.dataset.n).toBe(String(P + 1));
    expect(el.querySelector('.tb-board')!.getAttribute('data-fen')).toBe(fenAfter(lasker.moves, P + 1));
    expect(root.classList.contains('traps--dark')).toBe(true);
    expect(el.querySelector('.tb-ring')!.getAttribute('data-square')).toBe('g1');
    expect(noteShown(el)).toBe(true);
    expect(el.querySelector('.traps__caption')!.textContent).toBe(lasker.caption);
    expect(play.textContent).toBe('Replay');
    expect(three.boards).toHaveLength(0);
  });
});

describe('Gambit Room: the 3D theatre', () => {
  it('with WebGL and motion, loads the 3D board, plays the beats and ends dark on the punchline', async () => {
    gl.ok = true;
    reduce = false;
    vi.useFakeTimers();
    const { el } = mountTraps({ openingId: 'albin', trapId: 'lasker' });
    const root = el.querySelector<HTMLElement>('.traps')!;
    expect(el.querySelector<HTMLElement>('.traps__board-loading')!.hidden).toBe(false);
    await vi.advanceTimersByTimeAsync(50);
    expect(three.boards).toHaveLength(1);
    const b = three.boards[0] as Fake3d;
    expect(root.dataset.mode).toBe('3d');
    expect(root.dataset.state).toBe('playing');
    // A crossfade, not a cut: the 3D canvas fades in over the 2D board, which then leaves.
    expect(el.querySelector('.traps__board3d')!.classList.contains('board3d-in')).toBe(true);
    expect(el.querySelector('.tb-board')!.classList.contains('board2d-out')).toBe(true);
    expect(el.querySelector<HTMLElement>('.traps__board-loading')!.hidden).toBe(true);
    await vi.advanceTimersByTimeAsync(400);
    expect(el.querySelector('.tb-board')).toBeNull();
    expect(el.querySelector('.traps__board3d')!.classList.contains('board3d-in')).toBe(false);
    await vi.advanceTimersByTimeAsync(13_000);
    expect(root.dataset.state).toBe('done');
    expect(root.dataset.n).toBe(String(P + 1));
    expect(b.fen).toBe(fenAfter(lasker.moves, P + 1));
    expect(b.shots[0]).toBe('overview');
    expect(b.shots).toContain('follow');
    expect(b.shots[b.shots.length - 1]).toBe('punchline');
    expect(b.hint).toBe('g1');
    expect(b.accent).toBe('trap');
    expect(root.classList.contains('traps--dark')).toBe(true);
    expect(el.querySelector<HTMLElement>('.traps__note')!.hidden).toBe(false);
    expect(el.querySelector('.traps__replay')!.textContent).toBe('Replay');
  });

  it('a step during the sequence stops it; unmount aborts it and destroys the board', async () => {
    gl.ok = true;
    reduce = false;
    vi.useFakeTimers();
    const { el, unmount } = mountTraps({ openingId: 'albin', trapId: 'lasker' });
    await vi.advanceTimersByTimeAsync(1500);
    const root = el.querySelector<HTMLElement>('.traps')!;
    expect(root.dataset.state).toBe('playing');
    el.querySelector<HTMLButtonElement>('.traps__back')!.click();
    const n = Number(root.dataset.n);
    await vi.advanceTimersByTimeAsync(13_000);
    expect(root.dataset.n).toBe(String(n));
    expect(root.dataset.state).toBe('idle');
    el.querySelector<HTMLButtonElement>('.traps__replay')!.click();
    await vi.advanceTimersByTimeAsync(2000);
    expect(root.dataset.state).toBe('playing');
    const b = three.boards[0] as Fake3d;
    unmount();
    cleanup = [];
    expect(b.destroyed).toBe(true);
    const at = b.fen;
    await vi.advanceTimersByTimeAsync(13_000);
    expect(b.fen).toBe(at);
  });

  it('the caption waits for the piece to land and the stage to go dark (sequence)', async () => {
    gl.ok = true;
    reduce = false;
    three.holdFen = fenAfter(lasker.moves, P + 1);
    vi.useFakeTimers();
    const { el } = mountTraps({ openingId: 'albin', trapId: 'lasker' });
    const root = el.querySelector<HTMLElement>('.traps')!;
    await vi.advanceTimersByTimeAsync(13_000);
    // The punchline's move is under way: listed, but not yet said, and no caption.
    expect(root.dataset.n).toBe(String(P + 1));
    expect(three.land).not.toBeNull();
    expect(root.classList.contains('traps--dark')).toBe(false);
    expect(noteShown(el)).toBe(false);
    expect(el.querySelector('.traps__move')!.textContent).toBe('7. Ke2');
    three.land!();
    await vi.advanceTimersByTimeAsync(0);
    expect(root.classList.contains('traps--dark')).toBe(true);
    expect(noteShown(el)).toBe(true);
    expect(el.querySelector('.traps__move')!.textContent).toBe('7… fxg1=N+');
    expect(el.querySelector('.traps__note-title')!.textContent).toBe('Where White went wrong: 6. Bxb4??');
    await vi.advanceTimersByTimeAsync(5_000);
    expect(root.dataset.state).toBe('done');
    expect(noteShown(el)).toBe(true);
  });

  it('the caption waits for the piece to land on a step to the punchline too', async () => {
    gl.ok = true;
    reduce = false;
    three.holdFen = fenAfter(lasker.moves, P + 1);
    const { el } = mountTraps({ openingId: 'albin', trapId: 'lasker' });
    await settle();
    expect(three.boards).toHaveLength(1);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'End' }));
    const root = el.querySelector<HTMLElement>('.traps')!;
    expect(root.dataset.n).toBe(String(P + 1));
    expect(noteShown(el)).toBe(false);
    expect(root.classList.contains('traps--dark')).toBe(false);
    three.land!();
    await settle(2);
    expect(root.classList.contains('traps--dark')).toBe(true);
    expect(noteShown(el)).toBe(true);
    expect((three.boards[0] as Fake3d).hint).toBe('g1');
  });

  it('if the 3D board cannot start, the 2D step-through stays with the one-line note', async () => {
    gl.ok = true;
    reduce = false;
    three.mode = 'fail';
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const ctx = makeCtx();
    const el = document.createElement('div');
    document.body.append(el);
    cleanup.push(mount(el, { openingId: 'albin', trapId: 'lasker' }, ctx));
    await settle();
    const root = el.querySelector<HTMLElement>('.traps')!;
    expect(root.dataset.mode).toBe('2d');
    expect(el.querySelector('.tb-board')).not.toBeNull();
    expect(el.querySelector('.traps__view-note')!.textContent).toBe('3D board could not start — 2D board is active');
    expect(el.querySelector<HTMLElement>('.traps__board-loading')!.hidden).toBe(true);
    expect(el.querySelector('.traps__replay')!.textContent).toBe('Play');
    expect(ctx.state.settings.boardMode).toBe('2d');
    expect(ctx.saves).toBe(0);
  });

  it('with reduced motion it stays on the 2D board even with WebGL', async () => {
    gl.ok = true;
    const { el } = mountTraps({ openingId: 'albin', trapId: 'lasker' });
    await settle();
    expect(three.boards).toHaveLength(0);
    expect(el.querySelector<HTMLElement>('.traps')!.dataset.mode).toBe('2d');
    expect(el.querySelector<HTMLElement>('.traps__view-note')!.hidden).toBe(true);
  });
});
