import { Chess } from 'chess.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseRoute } from '../../src/app/router';
import { squareXY } from '../../src/board/geometry';
import { expandLine, fenAfter } from '../../src/data/expand';
import type { Side } from '../../src/data/types';
import { BEAT_MS, backIn, gradeWords, mount, nextUnlearned, resolveTarget } from '../../src/screens/drill';
import { dueAfterDays } from '../../src/srs/schedule';
import { card, makeCtx, NOW } from '../helpers/ctx';

const SIZE = 800;

let cleanup: (() => void)[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  // Reduced motion: no tweens and instant beats, so a few macrotask turns settle everything.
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
  const un = mount(el, params, ctx);
  cleanup.push(un);
  const svg = el.querySelector('svg');
  if (svg) {
    svg.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: SIZE, height: SIZE, right: SIZE, bottom: SIZE, x: 0, y: 0, toJSON() {} }) as DOMRect;
  }
  return { el, ctx, un };
}

// Fake timers: the reply beat (BEAT_MS) is time, kept with reduced motion; each turn lets one pass.
const settle = async (turns = 6) => {
  for (let i = 0; i < turns; i++) await vi.advanceTimersByTimeAsync(BEAT_MS);
};

function side(el: HTMLElement): Side {
  // a1 is drawn bottom-left for White, top-right for Black.
  const ranks = [...el.querySelectorAll('.tb-coords text')].map((t) => t.textContent).filter((t) => /\d/.test(t!));
  return ranks[0] === '8' ? 'white' : 'black';
}

function tap(el: HTMLElement, sq: string) {
  const grid = el.querySelector<HTMLElement>('[role="grid"]')!;
  const { x, y } = squareXY(sq, side(el));
  const at = { clientX: (x + 0.5) * (SIZE / 8), clientY: (y + 0.5) * (SIZE / 8), pointerId: 1, button: 0, isPrimary: true, bubbles: true };
  grid.dispatchEvent(new PointerEvent('pointerdown', at));
  grid.dispatchEvent(new PointerEvent('pointerup', at));
}

/** Play `san` from the board's current position by two taps. */
async function play(el: HTMLElement, san: string) {
  const m = new Chess(fen(el)).move(san);
  tap(el, m.from);
  tap(el, m.to);
  if (m.promotion) el.querySelector<HTMLButtonElement>(`.tb-promo__option[data-piece="${m.promotion}"]`)!.click();
  await settle();
}

async function wrong(el: HTMLElement, from: string, to: string) {
  tap(el, from);
  tap(el, to);
  await settle();
}

const fen = (el: HTMLElement) => el.querySelector<HTMLElement>('.tb-board')!.dataset.fen!;
const text = (el: HTMLElement, sel: string) => el.querySelector(sel)!.textContent;
const phase = (el: HTMLElement) => el.querySelector<HTMLElement>('.drill')!.dataset.phase;
const ring = (el: HTMLElement) => el.querySelector('.tb-ring')!.getAttribute('data-square');
const cells = (el: HTMLElement) => [...el.querySelectorAll('.mv')].map((c) => c.textContent);

async function start(el: HTMLElement) {
  el.querySelector<HTMLButtonElement>('.drill__start')!.click();
  await settle();
}

const italian = () => makeCtx().openings.find((o) => o.id === 'italian')!;
const MAIN = () => italian().main.moves;

describe('drill intro', () => {
  it('names the opening and line and the side before the first move', () => {
    const { el } = mountDrill({ openingId: 'italian', lineId: 'main' });
    expect(phase(el)).toBe('intro');
    expect(text(el, '.explore__name')).toBe('Italian Game');
    expect(text(el, '.drill__label')).toBe('C54 · Main line');
    expect(text(el, '.drill__kicker')).toBe('You play White');
    expect(text(el, '.drill__move')).toBe('Main line');
    expect(fen(el)).toBe(fenAfter(MAIN(), 0));
    expect(el.querySelector<HTMLElement>('.drill__start')!.hidden).toBe(false);
    expect(el.querySelector('.tb-board--interactive')).toBeNull();
  });

  it('without WebGL (happy-dom has none), shows a disabled 3D option with its reason', () => {
    const { el } = mountDrill({ openingId: 'italian' });
    const [b2, b3] = el.querySelectorAll<HTMLButtonElement>('.drill__seg-btn');
    expect(b2.getAttribute('aria-pressed')).toBe('true');
    expect(b3.disabled).toBe(true);
    expect(text(el, '.drill__view-note')).toBe('3D needs WebGL — 2D board is active');
  });
});

describe('drill play', () => {
  it('a correct move advances and auto-plays the reply', async () => {
    const { el } = mountDrill({ openingId: 'italian', lineId: 'main' });
    await start(el);
    expect(el.querySelector('.tb-board--interactive')).not.toBeNull();
    // No kicker above the move: the prompt is one sentence, and no idea before the move (it would give it away).
    expect(el.querySelector<HTMLElement>('.drill__kicker')!.hidden).toBe(true);
    expect(text(el, '.drill__move')).toBe('1.?');
    expect(text(el, '.drill__text')).toBe('Your move as White.');

    await play(el, 'e4');
    expect(fen(el)).toBe(fenAfter(MAIN(), 2));
    expect(cells(el)).toEqual(['e4', 'e5', '?']);
    expect(text(el, '.drill__move')).toBe('2.?');
    expect(text(el, '.drill__count-move')).toBe('Move 2 of 11');
    // The prompt says nothing about the move to find; the recap shows your move and the reply.
    expect(text(el, '.drill__text')).toBe('Your move as White.');
    const notes = [...el.querySelectorAll('.drill__note')].map((n) => n.textContent);
    expect(notes).toEqual([`1. e4${MAIN()[0].idea}`, `1… e5${MAIN()[1].idea}`]);
  });

  it('keeps the reply beat with reduced motion: "Correct" holds, then the reply plays', async () => {
    const { el } = mountDrill({ openingId: 'italian', lineId: 'main' });
    await start(el);
    const m = new Chess(fen(el)).move('e4');
    tap(el, m.from);
    tap(el, m.to);
    await vi.advanceTimersByTimeAsync(0);
    // Your move is on the board and named; the reply waits for the beat (time, not movement).
    expect(fen(el)).toBe(fenAfter(MAIN(), 1));
    expect(text(el, '.drill__kicker')).toBe('Correct');
    expect(text(el, '.drill__move')).toBe('1. e4');
    await vi.advanceTimersByTimeAsync(BEAT_MS - 1);
    expect(fen(el)).toBe(fenAfter(MAIN(), 1));
    await vi.advanceTimersByTimeAsync(1);
    // Pieces still jump: the reply lands at once when the beat ends.
    expect(fen(el)).toBe(fenAfter(MAIN(), 2));
    await vi.advanceTimersByTimeAsync(0);
    expect(text(el, '.drill__text')).toBe('Your move as White.');
  });

  it('a wrong move restores the position and turns the lights out on the piece to move', async () => {
    const { el } = mountDrill({ openingId: 'italian', lineId: 'main' });
    await start(el);
    await wrong(el, 'a2', 'a3');
    expect(fen(el)).toBe(fenAfter(MAIN(), 0));
    expect(ring(el)).toBe('e2');
    expect(el.querySelector('.tb-board--lights-out')).not.toBeNull();
    expect(text(el, '.drill__text')).toBe('Not quite. Look at the lit piece.');
    expect(el.querySelector<HTMLButtonElement>('.drill__hint')!.disabled).toBe(true);
    // Found after the hint: the lights come back up.
    await play(el, 'e4');
    expect(el.querySelector('.tb-board--lights-out')).toBeNull();
    expect(fen(el)).toBe(fenAfter(MAIN(), 2));
  });

  it('the error flash on the tried square survives the lights going out', async () => {
    // The board keeps flashes (error / ok) apart from the hint ring: setPosition clears
    // flashes, so the drill restores first, then flashes, then lights the piece.
    const { el } = mountDrill({ openingId: 'italian', lineId: 'main' });
    await start(el);
    tap(el, 'a2');
    tap(el, 'a3');
    const flash = el.querySelector('.tb-flash--error');
    expect(flash?.getAttribute('data-square')).toBe('a3');
    expect(ring(el)).toBe('e2');
    // The flash paints above the dimmed board (same layer as the ring, after the dim).
    const svg = el.querySelector('svg')!;
    const order = [...svg.children];
    expect(order.indexOf(el.querySelector('.tb-dim')!)).toBeLessThan(order.indexOf(flash!.parentElement!));
  });

  it('a second wrong move reveals the answer and carries on', async () => {
    const { el } = mountDrill({ openingId: 'italian', lineId: 'main' });
    await start(el);
    await wrong(el, 'a2', 'a3');
    await wrong(el, 'h2', 'h3');
    expect(fen(el)).toBe(fenAfter(MAIN(), 2));
    expect(el.querySelector('.mv[data-ply="0"]')!.classList.contains('mv--revealed')).toBe(true);
    expect(ring(el)).toBeNull();
    expect(text(el, '.drill__move')).toBe('2.?');
  });

  it('Hint lights the piece; Show answer plays it', async () => {
    const { el } = mountDrill({ openingId: 'italian', lineId: 'main' });
    await start(el);
    el.querySelector<HTMLButtonElement>('.drill__hint')!.click();
    expect(ring(el)).toBe('e2');
    expect(text(el, '.drill__text')).toBe('Look at the lit piece.');
    el.querySelector<HTMLButtonElement>('.drill__answer')!.click();
    await settle();
    expect(fen(el)).toBe(fenAfter(MAIN(), 2));
  });

  it('Black: White’s first move plays in after Start', async () => {
    const { el } = mountDrill({ openingId: 'albin', lineId: 'main' });
    expect(side(el)).toBe('black');
    await start(el);
    const albin = makeCtx().openings.find((o) => o.id === 'albin')!;
    expect(fen(el)).toBe(fenAfter(albin.main.moves, 1));
    expect(text(el, '.drill__move')).toBe('1…?');
  });
});

describe('drill results', () => {
  async function playLine(el: HTMLElement, sans: string[], player: Side) {
    for (let i = player === 'white' ? 0 : 1; i < sans.length; i += 2) await play(el, sans[i]);
  }

  it('a clean run writes a card with reps 1 and grade 2', async () => {
    const { el, ctx } = mountDrill({ openingId: 'italian', lineId: 'main' });
    await start(el);
    await playLine(el, MAIN().map((p) => p.san), 'white');
    expect(phase(el)).toBe('result');
    const c = ctx.state.cards['italian/main'];
    expect(c).toMatchObject({ reps: 1, intervalDays: 1, ease: 2.6, lapses: 0, due: dueAfterDays(NOW, 1) });
    expect(ctx.saves).toBe(1);
    expect(text(el, '.drill__move')).toBe('Clean — no hints');
    expect(text(el, '.drill__text')).toBe('Back tomorrow.');
    expect(text(el, '.drill__count-move')).toBe('Move 11 of 11');
  });

  it('a hint grades 1, Show answer grades 0', async () => {
    const one = mountDrill({ openingId: 'italian', lineId: 'main' });
    await start(one.el);
    el(one.el, '.drill__hint').click();
    await playLine(one.el, MAIN().map((p) => p.san), 'white');
    expect(one.ctx.state.cards['italian/main']).toMatchObject({ reps: 1, ease: 2.35 });
    expect(text(one.el, '.drill__move')).toBe('Needed a hint');

    const zero = mountDrill({ openingId: 'italian', lineId: 'main' });
    await start(zero.el);
    el(zero.el, '.drill__answer').click();
    await settle();
    await playLine(zero.el, MAIN().slice(2).map((p) => p.san), 'white');
    expect(zero.ctx.state.cards['italian/main']).toMatchObject({ reps: 0, lapses: 1 });
    expect(text(zero.el, '.drill__move')).toBe('Needed the answer');
    expect(text(zero.el, '.drill__text')).toBe('Back in 10 minutes.');
  });

  it('a run before the line is due is practice: the interval does not grow', async () => {
    const ctx = makeCtx([card('italian', 'main', 5, 10)]);
    const { el } = mountDrill({ openingId: 'italian', lineId: 'main' }, ctx);
    await start(el);
    await playLine(el, MAIN().map((p) => p.san), 'white');
    const c = ctx.state.cards['italian/main'];
    expect(c).toMatchObject({ intervalDays: 10, reps: 2, due: dueAfterDays(NOW, 10) });
    expect(el.querySelector<HTMLElement>('.drill__mastered')!.hidden).toBe(true);
    expect(text(el, '.drill__text')).toBe('Not due yet, so this run was practice. Back in 10 days.');
  });

  it('shows "Line mastered" when the interval reaches 21 days', async () => {
    const ctx = makeCtx([card('italian', 'main', 0, 10)]);
    const { el } = mountDrill({ openingId: 'italian', lineId: 'main' }, ctx);
    await start(el);
    await playLine(el, MAIN().map((p) => p.san), 'white');
    expect(ctx.state.cards['italian/main'].intervalDays).toBe(25);
    expect(el.querySelector<HTMLElement>('.drill__mastered')!.hidden).toBe(false);
    expect(el.querySelector('.drill--mastered')).not.toBeNull();
    expect(el.querySelector('.drill--mastered-first')).not.toBeNull();
  });

  it('shows "Line mastered" (without the sweep) on a clean review of a 25-day card', async () => {
    const ctx = makeCtx([card('italian', 'main', 0, 25)]);
    const { el } = mountDrill({ openingId: 'italian', lineId: 'main' }, ctx);
    await start(el);
    await playLine(el, MAIN().map((p) => p.san), 'white');
    expect(ctx.state.cards['italian/main'].intervalDays).toBeGreaterThanOrEqual(21);
    expect(el.querySelector<HTMLElement>('.drill__mastered')!.hidden).toBe(false);
    expect(el.querySelector('.drill--mastered')).not.toBeNull();
    // The spotlight sweep belongs to the review that first crosses 21 days.
    expect(el.querySelector('.drill--mastered-first')).toBeNull();
  });

  it('a trap drill accepts the knight underpromotion, writes no card and shows the caption', async () => {
    const { el, ctx } = mountDrill({ openingId: 'albin', lineId: 'trap-lasker' });
    const albin = ctx.openings.find((o) => o.id === 'albin')!;
    const trap = albin.traps.find((t) => t.id === 'lasker')!;
    expect(text(el, '.drill__move')).toBe('Lasker Trap');
    await start(el);
    await playLine(el, trap.moves.slice(0, trap.punchlinePly + 1).map((p) => p.san), 'black');
    expect(phase(el)).toBe('result');
    expect(fen(el)).toBe(fenAfter(trap.moves, trap.punchlinePly + 1));
    expect(ctx.state.cards).toEqual({});
    expect(ctx.saves).toBe(0);
    expect(text(el, '.drill__text')).toBe(trap.caption);
    expect(text(el, '.drill__next')).toContain('Try it again');
  });

  it('Next line picks another line of the opening', async () => {
    const { el } = mountDrill({ openingId: 'italian' });
    expect(el.querySelector<HTMLElement>('.drill')!.dataset.line).toBe('main');
    await start(el);
    await playLine(el, MAIN().map((p) => p.san), 'white');
    el.querySelector<HTMLButtonElement>('.drill__next')!.click();
    expect(phase(el)).toBe('intro');
    expect(el.querySelector<HTMLElement>('.drill')!.dataset.line).toBe(italian().sidelines[0].id);
  });
});

function el(root: HTMLElement, sel: string) {
  return root.querySelector<HTMLButtonElement>(sel)!;
}

describe('drill sessions', () => {
  it('#/drill runs the due lines, most overdue first', async () => {
    const ctx = makeCtx([card('latvian', 'main', -1), card('italian', 'main', -3)]);
    const { el } = mountDrill({}, ctx);
    expect(el.querySelector<HTMLElement>('.drill')!.dataset.opening).toBe('italian');
    expect(text(el, '.drill__count-session')).toBe('Line 1 of 2');
    await start(el);
    for (let i = 0; i < MAIN().length; i += 2) await play(el, MAIN()[i].san);
    expect(text(el, '.drill__next')).toContain('Next due line');
    el.querySelector<HTMLButtonElement>('.drill__next')!.click();
    expect(el.querySelector<HTMLElement>('.drill')!.dataset.opening).toBe('latvian');
    expect(text(el, '.drill__count-session')).toBe('Line 2 of 2');
  });

  it('nothing due: a calm note that offers the next unlearned line', () => {
    const ctx = makeCtx([card('accelerated-london', 'main', 5)]);
    const { el } = mountDrill({}, ctx);
    expect(text(el, 'h1')).toBe('Nothing due tonight');
    const cta = el.querySelector<HTMLAnchorElement>('.btn--primary')!;
    expect(cta.getAttribute('href')).toBe('#/drill/italian/main');
    expect(text(el, '.drill-empty__soon')).toContain('Accelerated London · Main line');
    expect(nextUnlearned(ctx)!.opening.id).toBe('italian');
  });

  it('unknown openings, lines and traps get a not-found view', () => {
    expect(text(mountDrill({ openingId: 'nope' }).el, 'h1')).toBe('Opening not found');
    expect(text(mountDrill({ openingId: 'italian', lineId: 'nope' }).el, 'h1')).toBe('Line not found');
    expect(text(mountDrill({ openingId: 'albin', lineId: 'trap-nope' }).el, 'h1')).toBe('Trap not found');
  });

  it('a trap set against you is not drilled: a calm note links to the main line (I3)', () => {
    for (const [openingId, trapId] of [['caro-kann', 'smothered-d6'], ['ruy-lopez', 'noahs-ark']]) {
      const { el, ctx } = mountDrill({ openingId, lineId: `trap-${trapId}` });
      expect(text(el, 'h1')).toBe('Not a trap to drill');
      expect(el.querySelector('.drill')).toBeNull();
      expect(el.querySelector('.ph__note')!.textContent).toContain('a trap set against you');
      const cta = el.querySelector<HTMLAnchorElement>('.btn--primary')!;
      expect(cta.textContent).toBe('Drill the main line');
      expect(cta.getAttribute('href')).toBe(`#/drill/${openingId}/main`);
      expect(ctx.saves).toBe(0);
    }
    // A trap for you still drills.
    expect(mountDrill({ openingId: 'albin', lineId: 'trap-lasker' }).el.querySelector('.drill')).not.toBeNull();
  });

  it('unmount destroys the board and stops pending beats', async () => {
    const { el, un, ctx } = mountDrill({ openingId: 'albin', lineId: 'main' });
    el.querySelector<HTMLButtonElement>('.drill__start')!.click();
    un();
    await settle();
    expect(el.children).toHaveLength(0);
    expect(ctx.saves).toBe(0);
  });
});

describe('drill helpers', () => {
  it('parses a trap lineId route', () => {
    expect(parseRoute('#/drill/albin/trap-lasker')).toEqual({
      name: 'drill',
      params: { openingId: 'albin', lineId: 'trap-lasker' },
    });
    const ctx = makeCtx();
    const t = resolveTarget(ctx.openings.find((o) => o.id === 'albin')!, 'trap-lasker')!;
    expect(t.trap!.id).toBe('lasker');
    expect(t.plies.at(-1)!.san).toBe('fxg1=N+');
    const l = resolveTarget(ctx.openings.find((o) => o.id === 'italian')!, 'two-knights')!;
    expect(l.plies).toEqual(expandLine(ctx.openings.find((o) => o.id === 'italian')!, 'two-knights'));
  });

  it('puts grades and intervals in plain words', () => {
    expect([2, 1, 0].map((g) => gradeWords(g as 0 | 1 | 2))).toEqual([
      'Clean — no hints',
      'Needed a hint',
      'Needed the answer',
    ]);
    expect(backIn(NOW + 10 * 60_000, NOW)).toBe('Back in 10 minutes');
    expect(backIn(dueAfterDays(NOW, 1), NOW)).toBe('Back tomorrow');
    expect(backIn(dueAfterDays(NOW, 3), NOW)).toBe('Back in 3 days');
    // Study days, not 24-hour blocks: 04:00 tomorrow is "tomorrow" even from 21:00 today.
    const ninePm = new Date(NOW);
    ninePm.setHours(21, 0, 0, 0);
    expect(backIn(dueAfterDays(ninePm.getTime(), 1), ninePm.getTime())).toBe('Back tomorrow');
    const twoPm = new Date(NOW);
    twoPm.setHours(14, 0, 0, 0);
    expect(backIn(twoPm.getTime() + 3 * 3_600_000, twoPm.getTime())).toBe('Back in 3 hours');
  });
});
