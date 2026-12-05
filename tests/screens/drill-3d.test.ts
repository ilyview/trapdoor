import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BoardView, CameraApi, HighlightTone, Uci } from '../../src/board/types';
import { fenAfter, expandLine } from '../../src/data/expand';
import type { Arrow, Side } from '../../src/data/types';
import { italian } from '../../src/data/openings/italian';
import { BEAT_MS, mount } from '../../src/screens/drill';
import { makeCtx } from '../helpers/ctx';

/** A stand-in for the 3D board: WebGL does not run in happy-dom. */
interface Fake3d extends BoardView {
  camera: CameraApi;
  root: HTMLElement;
  state: { fen: string | null; lastMove?: [string, string]; orientation: Side; hint: string | null; arrows: Arrow[]; interactive: boolean };
  emit(m: Uci): void;
  destroyed: boolean;
}

const three = vi.hoisted(() => ({
  mode: 'ok' as 'ok' | 'fail' | 'pending',
  release: null as null | (() => void),
  boards: [] as unknown[],
}));

vi.mock('../../src/board3d/three-board', () => ({
  createThreeBoard: async (host: HTMLElement) => {
    if (three.mode === 'fail') throw new Error('no WebGL renderer');
    if (three.mode === 'pending') await new Promise<void>((r) => (three.release = r));
    const root = document.createElement('div');
    root.className = 'tb3-board';
    const surface = document.createElement('div');
    surface.className = 'tb3-surface';
    surface.tabIndex = 0;
    root.append(surface);
    host.append(root);
    const listeners: ((m: Uci) => void)[] = [];
    const b: Fake3d = {
      root,
      destroyed: false,
      state: { fen: null, orientation: 'white', hint: null, arrows: [], interactive: false },
      camera: { goTo: async () => {} },
      async setPosition(fen, opts) {
        b.state.fen = fen;
        b.state.lastMove = opts?.lastMove;
        root.dataset.fen = fen;
      },
      setArrows(a) {
        b.state.arrows = a;
      },
      setHighlight(sq: string | null, tone: HighlightTone = 'hint') {
        if (sq === null || tone === 'ok') b.state.hint = null;
        else if (tone === 'hint') b.state.hint = sq;
      },
      setOrientation(s) {
        b.state.orientation = s;
      },
      setInteractive(on) {
        b.state.interactive = on;
      },
      onMove(cb) {
        listeners.push(cb);
      },
      emit(m) {
        for (const cb of listeners) cb(m);
      },
      destroy() {
        b.destroyed = true;
        root.remove();
      },
    };
    three.boards.push(b);
    return b;
  },
}));

// Fake timers: the reply beat (BEAT_MS) is time, kept with reduced motion; each turn lets one pass.
const settle = async (turns = 8) => {
  for (let i = 0; i < turns; i++) await vi.advanceTimersByTimeAsync(BEAT_MS);
};

let cleanup: (() => void)[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  three.mode = 'ok';
  three.release = null;
  three.boards = [];
  // WebGL is there; motion is reduced so beats and moves are instant.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ getExtension: () => null } as unknown as RenderingContext);
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (q: string) =>
      ({
        matches: q.includes('reduce'),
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
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function mountDrill(params: { openingId?: string; lineId?: string }, ctx = makeCtx()) {
  const el = document.createElement('div');
  document.body.append(el);
  cleanup.push(mount(el, params, ctx));
  return { el, ctx };
}

const seg = (el: HTMLElement) => el.querySelectorAll<HTMLButtonElement>('.drill__seg-btn');
const last3d = () => three.boards[three.boards.length - 1] as Fake3d;
const MAIN = () => expandLine(italian, 'main');

describe('drill: the 3D board', () => {
  it('2D is the default; with WebGL the 3D option is on offer, with no note', () => {
    const { el, ctx } = mountDrill({ openingId: 'italian', lineId: 'main' });
    const [b2, b3] = seg(el);
    expect(ctx.state.settings.boardMode).toBe('2d');
    expect(b2.getAttribute('aria-pressed')).toBe('true');
    expect(b3.disabled).toBe(false);
    expect(el.querySelector<HTMLElement>('.drill__view-note')!.hidden).toBe(true);
    expect(el.querySelector('.tb-board')).not.toBeNull();
    expect(three.boards).toHaveLength(0);
  });

  it('choosing 3D saves the choice and swaps the board in place, keeping the game', async () => {
    const { el, ctx } = mountDrill({ openingId: 'caro-kann', lineId: 'main' });
    el.querySelector<HTMLButtonElement>('.drill__start')!.click();
    await settle();
    // Black: White's first move is on the board and it is our move.
    const fen = el.querySelector<HTMLElement>('.tb-board')!.dataset.fen!;
    seg(el)[1].click();
    expect(ctx.state.settings.boardMode).toBe('3d');
    expect(ctx.saves).toBe(1);
    await settle();
    const b = last3d();
    expect(el.querySelector('.tb-board')).toBeNull();
    expect(el.querySelector('.drill .tb3-board')).not.toBeNull();
    expect(b.state.fen).toBe(fen);
    expect(b.state.orientation).toBe('black');
    expect(b.state.lastMove).toEqual(['e2', 'e4']);
    expect(b.state.interactive).toBe(true);
    expect(seg(el)[1].getAttribute('aria-pressed')).toBe('true');
    expect(seg(el)[0].getAttribute('aria-pressed')).toBe('false');
  });

  it('keeps the hint lit across a swap, and plays on through the 3D board', async () => {
    const { el } = mountDrill({ openingId: 'italian', lineId: 'main' });
    el.querySelector<HTMLButtonElement>('.drill__start')!.click();
    await settle();
    el.querySelector<HTMLButtonElement>('.drill__hint')!.click();
    seg(el)[1].click();
    await settle();
    const b = last3d();
    expect(b.state.hint).toBe('e2');
    // The 3D board's move reaches the drill.
    b.emit({ from: 'e2', to: 'e4' });
    await settle();
    expect(b.state.fen).toBe(fenAfter(MAIN(), 2));
    expect(el.querySelector('.drill__text')!.textContent).toBe('Your move as White.');
  });

  it('shows a quiet loading note on the stage while 3D loads, the 2D board still up', async () => {
    three.mode = 'pending';
    const { el } = mountDrill({ openingId: 'italian', lineId: 'main' });
    seg(el)[1].click();
    await settle();
    const note = el.querySelector<HTMLElement>('.drill__board-loading')!;
    expect(note.hidden).toBe(false);
    expect(el.querySelector('.tb-board')).not.toBeNull();
    three.release!();
    await settle();
    expect(note.hidden).toBe(true);
    expect(el.querySelector('.tb-board')).toBeNull();
  });

  it('a failed 3D load on a visit with 3D saved keeps the saved choice for next time', async () => {
    three.mode = 'fail';
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const ctx = makeCtx([], { settings: { boardMode: '3d', includeAdvanced: false } });
    const save = vi.spyOn(ctx.store, 'save');
    const { el } = mountDrill({ openingId: 'italian', lineId: 'main' }, ctx);
    await settle();
    expect(el.querySelector('.tb-board')).not.toBeNull();
    expect(el.querySelector('.drill__view-note')!.textContent).toBe('3D board could not start — 2D board is active');
    expect(seg(el)[0].getAttribute('aria-pressed')).toBe('true');
    expect(ctx.state.settings.boardMode).toBe('3d');
    expect(ctx.saves).toBe(0);
    for (const [s] of save.mock.calls) expect(s.settings.boardMode).not.toBe('2d');
  });

  it('falls back to 2D with a one-line note when 3D fails', async () => {
    three.mode = 'fail';
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { el, ctx } = mountDrill({ openingId: 'italian', lineId: 'main' });
    seg(el)[1].click();
    await settle();
    expect(el.querySelector('.tb-board')).not.toBeNull();
    expect(el.querySelector('.drill__board3d')).toBeNull();
    expect(el.querySelector<HTMLElement>('.drill__board-loading')!.hidden).toBe(true);
    const note = el.querySelector<HTMLElement>('.drill__view-note')!;
    expect(note.hidden).toBe(false);
    expect(note.textContent).toBe('3D board could not start — 2D board is active');
    expect(seg(el)[0].getAttribute('aria-pressed')).toBe('true');
    // The click saved '3d'; the failure does not overwrite it.
    expect(ctx.state.settings.boardMode).toBe('3d');
    expect(ctx.saves).toBe(1);
  });

  it('a saved 3D choice brings the 3D board up on the next visit; 2D swaps back', async () => {
    const ctx = makeCtx([], { settings: { boardMode: '3d', includeAdvanced: false } });
    const { el } = mountDrill({ openingId: 'italian', lineId: 'main' }, ctx);
    await settle();
    expect(el.querySelector('.drill .tb3-board')).not.toBeNull();
    const b = last3d();
    expect(b.state.fen).toBe(fenAfter(MAIN(), 0));
    seg(el)[0].click();
    await settle();
    expect(b.destroyed).toBe(true);
    expect(el.querySelector('.tb3-board')).toBeNull();
    expect(el.querySelector<HTMLElement>('.tb-board')!.dataset.fen).toBe(fenAfter(MAIN(), 0));
    expect(ctx.state.settings.boardMode).toBe('2d');
  });

  it('going back to 2D while 3D still loads drops the 3D board when it arrives', async () => {
    three.mode = 'pending';
    const { el } = mountDrill({ openingId: 'italian', lineId: 'main' });
    seg(el)[1].click();
    await settle();
    seg(el)[0].click();
    three.release!();
    await settle();
    expect(last3d().destroyed).toBe(true);
    expect(el.querySelector('.tb-board')).not.toBeNull();
    expect(el.querySelector('.drill__board3d')).toBeNull();
  });

  it('unmounting destroys the 3D board', async () => {
    const ctx = makeCtx([], { settings: { boardMode: '3d', includeAdvanced: false } });
    mountDrill({ openingId: 'italian', lineId: 'main' }, ctx);
    await settle();
    const b = last3d();
    for (const c of cleanup) c();
    cleanup = [];
    expect(b.destroyed).toBe(true);
  });
});
