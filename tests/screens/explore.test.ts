import { afterEach, describe, expect, it } from 'vitest';
import { expandLine, fenAfter } from '../../src/data/expand';
import { ALL_OPENINGS } from '../../src/data/openings';
import { lineLabel, moveLabel, mount, openingFamily, trapMarks } from '../../src/screens/explore';
import { makeCtx } from '../helpers/ctx';

let cleanup: (() => void)[] = [];
afterEach(() => {
  for (const c of cleanup) c();
  cleanup = [];
  document.body.innerHTML = '';
  history.replaceState(null, '', '#/');
});

function mountExplore(openingId: string, lineId?: string) {
  const ctx = makeCtx();
  const el = document.createElement('div');
  document.body.append(el);
  const un = mount(el, { openingId, lineId }, ctx);
  cleanup.push(un);
  return { el, ctx, un };
}

const key = (k: string) => document.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
const cursor = (el: HTMLElement) => Number(el.querySelector<HTMLElement>('.explore')!.dataset.n);
const fen = (el: HTMLElement) => el.querySelector<HTMLElement>('.tb-board')!.dataset.fen;
const current = (el: HTMLElement) => el.querySelector('.mv.is-current')?.textContent ?? null;

describe('explore stepping', () => {
  it('→ advances n, ← steps back, Home/End jump', () => {
    const { el, ctx } = mountExplore('italian');
    const main = ctx.openings.find((o) => o.id === 'italian')!.main.moves;
    expect(cursor(el)).toBe(0);
    expect(el.querySelector('.explore__idea')!.textContent).toContain('calm, classic plan');

    key('ArrowRight');
    expect(cursor(el)).toBe(1);
    expect(el.querySelector('.explore__move')!.textContent).toBe('1. e4');
    expect(current(el)).toBe('e4');

    for (let i = 0; i < 4; i++) key('ArrowRight');
    expect(cursor(el)).toBe(5);
    expect(fen(el)).toBe(fenAfter(main, 5));
    expect(el.querySelector('.explore__move')!.textContent).toBe('3. Bc4');

    key('ArrowLeft');
    expect(cursor(el)).toBe(4);
    expect(el.querySelector('.explore__move')!.textContent).toBe('2… Nc6');

    key('End');
    expect(cursor(el)).toBe(main.length);
    expect(el.querySelector<HTMLElement>('.explore__plans')!.hidden).toBe(false);
    expect(el.querySelector<HTMLAnchorElement>('.explore__drill')!.getAttribute('href')).toBe('#/drill/italian/main');
    key('ArrowRight');
    expect(cursor(el)).toBe(main.length);

    key('Home');
    expect(cursor(el)).toBe(0);
    expect(el.querySelector<HTMLButtonElement>('.explore__back')!.disabled).toBe(true);
  });

  it('Next / Back buttons and move buttons move the cursor', () => {
    const { el } = mountExplore('italian');
    el.querySelector<HTMLButtonElement>('.explore__next')!.click();
    el.querySelector<HTMLButtonElement>('.explore__next')!.click();
    expect(cursor(el)).toBe(2);
    el.querySelector<HTMLButtonElement>('.explore__back')!.click();
    expect(cursor(el)).toBe(1);
    key('End');
    el.querySelector<HTMLButtonElement>('.mv[data-n="7"]')!.click();
    expect(cursor(el)).toBe(7);
    expect(current(el)).toBe('c3');
  });

  it('lists only the moves played so far', () => {
    const { el } = mountExplore('italian');
    const shown = () => [...el.querySelectorAll<HTMLElement>('.mv')].filter((b) => !b.hidden).map((b) => b.textContent);
    expect(shown()).toEqual([]);
    expect(el.querySelector<HTMLElement>('.mlist__empty')!.hidden).toBe(false);
    expect([...el.querySelectorAll<HTMLElement>('.mrow')].every((r) => r.hidden)).toBe(true);
    for (let i = 0; i < 3; i++) key('ArrowRight');
    expect(shown()).toEqual(['e4', 'e5', 'Nf3']);
    expect(el.querySelector<HTMLElement>('.mlist__empty')!.hidden).toBe(true);
    const rows = [...el.querySelectorAll<HTMLElement>('.mrow')];
    expect(rows.filter((r) => !r.hidden)).toHaveLength(2);
    key('ArrowLeft');
    expect(shown()).toEqual(['e4', 'e5']);
  });

  it('writes the move glyph after the move and in the list', () => {
    const { el } = mountExplore('halloween');
    for (let i = 0; i < 7; i++) key('ArrowRight');
    expect(el.querySelector('.explore__move')!.textContent).toBe('4. Nxe5!?');
    expect(current(el)).toBe('Nxe5!?');
  });

  it('removes its key listener on unmount', () => {
    const { el, un } = mountExplore('italian');
    un();
    key('ArrowRight');
    expect(el.children).toHaveLength(0);
  });

  it('shows Black at the bottom for Black openings', () => {
    const { el } = mountExplore('albin');
    const ranks = [...el.querySelectorAll('.tb-coords text')].map((t) => t.textContent).filter((t) => /\d/.test(t!));
    expect(ranks[0]).toBe('1');
  });
});

describe('explore spotlight and arrows', () => {
  const board = (el: HTMLElement) => el.querySelector<HTMLElement>('.tb-board')!;
  const arrows = (el: HTMLElement) =>
    [...el.querySelectorAll<SVGGElement>('.tb-arrow')].map((a) => `${a.dataset.from}-${a.dataset.to}:${a.getAttribute('class')}`);

  it('at ply 0 the board sits in shadow with the first move’s piece in the light', () => {
    const { el } = mountExplore('italian');
    expect(board(el).classList.contains('tb-board--spot')).toBe(true);
    expect(board(el).dataset.focus).toBe('e2');
    // One pool on e2 and the warm wash on its square; no arrow yet.
    const on = [...el.querySelectorAll<SVGElement>('.tb-tint.is-on')];
    expect(on).toHaveLength(1);
    expect(on[0].style.transform).toBe('translate(4px, 6px)');
    expect(arrows(el)).toEqual([]);
    // Black openings light White's first move too, from Black's side of the board.
    const b = mountExplore('caro-kann');
    expect(board(b.el).dataset.focus).toBe('e2');
    // Once a move is played the light follows it; back at the start it returns.
    key('ArrowRight');
    expect(board(el).dataset.focus).toBeUndefined();
    key('Home');
    expect(board(el).dataset.focus).toBe('e2');
  });

  it('draws the move’s own arrow by default, in the cream move tone, and a knight’s curves', () => {
    const { el } = mountExplore('italian');
    key('ArrowRight');
    expect(arrows(el)).toEqual(['e2-e4:tb-arrow tb-arrow--move']);
    expect(el.querySelector('.tb-arrow__shaft')!.getAttribute('d')).toMatch(/^M\S+ \S+ L/);
    for (let i = 0; i < 2; i++) key('ArrowRight');
    // 2. Nf3: the knight's jump bends round the corner of its L (a quadratic).
    expect(arrows(el)).toEqual(['g1-f3:tb-arrow tb-arrow--move']);
    expect(el.querySelector('.tb-arrow__shaft')!.getAttribute('d')).toMatch(/ Q/);
    // A ply with its own arrows keeps them (9. d3 points at e4, not d2-d3).
    for (let i = 0; i < 6; i++) key('ArrowRight');
    expect(el.querySelector('.explore__move')!.textContent).toBe('5. d3');
    expect(arrows(el)).toEqual(['d3-e4:tb-arrow tb-arrow--move']);
  });
});

describe('explore keys and the opening sheet (M1)', () => {
  it('arrow keys and Home/End do not step the board while a dialog is open', () => {
    const { el } = mountExplore('italian');
    key('ArrowRight');
    expect(cursor(el)).toBe(1);
    el.querySelector<HTMLButtonElement>('.explore__picker')!.click();
    const sheet = document.querySelector<HTMLDialogElement>('dialog.sheet')!;
    expect(sheet.open).toBe(true);
    for (const k of ['ArrowRight', 'ArrowLeft', 'End', 'Home']) {
      const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true });
      sheet.querySelector('a')!.dispatchEvent(e);
      expect(cursor(el), k).toBe(1);
      expect(e.defaultPrevented, k).toBe(false);
    }
    sheet.close();
    key('ArrowRight');
    expect(cursor(el)).toBe(2);
  });
});

describe('explore lines', () => {
  it('a chip switches to the sideline at its first own ply and replaces the hash', () => {
    const { el, ctx } = mountExplore('italian');
    const lenBefore = history.length;
    const chip = [...el.querySelectorAll<HTMLButtonElement>('.linechip')].find((c) => c.textContent!.includes('Two Knights'))!;
    expect(chip.querySelector('.linechip__kicker')!.textContent).toBe('If they don’t play along');
    // The chip only appears once the cursor reaches the ply it branches after.
    expect(chip.closest<HTMLElement>('.mnote')!.hidden).toBe(true);
    for (let i = 0; i < 5; i++) key('ArrowRight');
    expect(chip.closest<HTMLElement>('.mnote')!.hidden).toBe(false);
    chip.click();

    const o = ctx.openings.find((x) => x.id === 'italian')!;
    const side = o.sidelines.find((l) => l.id === 'two-knights')!;
    expect(window.location.hash).toBe('#/explore/italian/two-knights');
    expect(history.length).toBe(lenBefore);
    expect(cursor(el)).toBe(side.branchPly + 1);
    expect(current(el)).toBe('Nf6');
    expect(fen(el)).toBe(fenAfter(expandLine(o, 'two-knights'), side.branchPly + 1));
    expect(el.querySelector('.explore__label')!.textContent).toBe(`C54 · ${side.name}`);

    const backChip = el.querySelector<HTMLButtonElement>('.linechip--main')!;
    expect(backChip.textContent).toContain('Back to main line');
    backChip.click();
    expect(window.location.hash).toBe('#/explore/italian');
    expect(el.querySelector('.linechip--main')).toBeNull();
  });

  it('“Drill this line” drills the line being explored (I4)', () => {
    const drillHref = (el: HTMLElement) => el.querySelector<HTMLAnchorElement>('.explore__drill')!.getAttribute('href');
    const { el } = mountExplore('italian');
    expect(drillHref(el)).toBe('#/drill/italian/main');
    [...el.querySelectorAll<HTMLButtonElement>('.linechip')].find((c) => c.textContent!.includes('Two Knights'))!.click();
    expect(drillHref(el)).toBe('#/drill/italian/two-knights');
    el.querySelector<HTMLButtonElement>('.linechip--main')!.click();
    expect(drillHref(el)).toBe('#/drill/italian/main');
    // Opened straight from a sideline route.
    expect(drillHref(mountExplore('albin', 'takes-d5').el)).toBe('#/drill/albin/takes-d5');
  });

  it('labels the gambits’ honest line “Best defence”, not “If they don’t play along” (I5)', () => {
    for (const [id, deviation] of [['halloween', 'no-nf6'], ['latvian', 'no-nf3'], ['alien', 'classical']]) {
      const { el, un } = mountExplore(id);
      const kickerOf = (lineId: string) => {
        const o = ALL_OPENINGS.find((x) => x.id === id)!;
        const name = o.sidelines.find((l) => l.id === lineId)!.name;
        const chip = [...el.querySelectorAll('.linechip')].find((c) => c.querySelector('.linechip__name')!.textContent === name)!;
        return chip.querySelector('.linechip__kicker')?.textContent;
      };
      expect(kickerOf('best-defence')).toBe('Best defence');
      expect(kickerOf(deviation)).toBe('If they don’t play along');
      un();
    }
  });

  it('follows a link back to an opening the shell thinks it is already showing', () => {
    const { el } = mountExplore('italian');
    [...el.querySelectorAll<HTMLButtonElement>('.linechip')].find((c) => c.textContent!.includes('Two Knights'))!.click();
    history.replaceState(null, '', '#/explore/italian');
    window.dispatchEvent(new Event('hashchange'));
    expect(el.querySelector('.explore__label')!.textContent).toBe('C54 · Main line');
    expect(cursor(el)).toBe(0);
  });

  it('marks the Albin Lasker trap on the last ply it shares with the main line', () => {
    const { el, ctx } = mountExplore('albin');
    const o = ctx.openings.find((x) => x.id === 'albin')!;
    expect(trapMarks(o.main.moves, o.traps)).toEqual([{ n: 6, trap: o.traps[0] }]);

    const mark = el.querySelector<HTMLAnchorElement>('.trapmark[data-trap="lasker"]')!;
    expect(mark).not.toBeNull();
    expect(mark.getAttribute('href')).toBe('#/traps/albin/lasker');
    expect(mark.textContent).toContain('Trap: Lasker Trap');
    expect(mark.dataset.n).toBe('6');
    expect(el.querySelector('.mv[data-n="6"]')!.classList.contains('mv--trap')).toBe(true);
    expect(el.querySelectorAll('.mv--trap')).toHaveLength(1);
    expect(mark.closest<HTMLElement>('.mnote')!.hidden).toBe(true);

    expect(el.querySelector('.trapnote')).toBeNull();
    // Ahead of the trap the panel warns about it, with its move number and caption.
    const aheadTitle = () => el.querySelector('.trapahead__title')?.textContent ?? null;
    expect(aheadTitle()).toBe('Trap ahead on move 3.');
    expect(el.querySelector('.trapahead__text')!.textContent).toContain(o.traps[0].caption);
    for (let i = 0; i < 6; i++) key('ArrowRight');
    expect(el.querySelector('.explore__move')!.textContent).toBe('3… d4');
    expect(el.querySelector('.trapnote__title')!.textContent).toBe('Trap: Lasker Trap');
    expect(aheadTitle()).toBeNull();
    expect(mark.closest<HTMLElement>('.mnote')!.hidden).toBe(false);
    key('ArrowRight');
    expect(el.querySelector('.trapnote')).toBeNull();
    expect(aheadTitle()).toBeNull();
  });

  it('shows the honesty note for the Halloween Gambit only', () => {
    const { el } = mountExplore('halloween');
    const note = el.querySelector<HTMLElement>('.explore__honesty')!;
    expect(note.textContent).toContain('objectively unsound');
    const tag = el.querySelector<HTMLElement>('.explore__tag')!;
    // The full note opens the line; after that a quiet tag carries it.
    expect(note.hidden).toBe(false);
    expect(tag.hidden).toBe(true);
    key('ArrowRight');
    expect(note.hidden).toBe(true);
    expect(tag.hidden).toBe(false);
    expect(tag.textContent).toBe('Unsound gambit');
    cleanup.pop()!();
    const italian = mountExplore('italian');
    expect(italian.el.querySelector('.explore__honesty')).toBeNull();
    expect(italian.el.querySelector('.explore__tag')).toBeNull();
  });

  it('makes the honesty tag reachable by keyboard, screen reader and tap', () => {
    const { el } = mountExplore('halloween');
    key('ArrowRight');
    const tag = el.querySelector<HTMLButtonElement>('.explore__tag')!;
    // A real, focusable button.
    expect(tag.tagName).toBe('BUTTON');
    tag.focus();
    expect(document.activeElement).toBe(tag);
    // Screen readers get the full text as its description.
    const desc = el.querySelector(`#${tag.getAttribute('aria-describedby')}`)!;
    expect(desc.textContent).toContain('objectively unsound');
    // A click or tap opens the full text; Escape closes it and keeps focus on the tag.
    const pop = el.querySelector<HTMLElement>(`#${tag.getAttribute('aria-controls')}`)!;
    expect(pop.hidden).toBe(true);
    expect(tag.getAttribute('aria-expanded')).toBe('false');
    tag.click();
    expect(pop.hidden).toBe(false);
    expect(pop.textContent).toContain('objectively unsound');
    expect(tag.getAttribute('aria-expanded')).toBe('true');
    tag.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(pop.hidden).toBe(true);
    expect(document.activeElement).toBe(tag);
    // Stepping the line closes it too.
    tag.click();
    key('ArrowRight');
    expect(pop.hidden).toBe(true);
  });

  it('shows a friendly not-found state for unknown openings and lines', () => {
    const a = mountExplore('nope');
    expect(a.el.querySelector('h1')!.textContent).toBe('Opening not found');
    expect(a.el.querySelector('a[href="#/"]')).not.toBeNull();
    const b = mountExplore('italian', 'nope');
    expect(b.el.querySelector('h1')!.textContent).toBe('Opening not found');
  });

  it('opens a sideline from the route', () => {
    const { el } = mountExplore('albin', 'takes-d5');
    expect(el.querySelector('.explore__label')!.textContent).toBe("D09 · Queen's Gambit Declined · White takes on d5: 3.cxd5");
    expect(el.querySelector('.linechip--main')).not.toBeNull();
  });
});

describe('moveLabel', () => {
  it('writes White and Black moves', () => {
    expect(moveLabel(6, 'Nxe5')).toBe('4. Nxe5');
    expect(moveLabel(9, 'd6')).toBe('5… d6');
  });

  it('appends a glyph', () => {
    expect(moveLabel(6, 'Nxe5', '!?')).toBe('4. Nxe5!?');
    expect(moveLabel(11, 'Bxb4', '??')).toBe('6… Bxb4??');
  });
});

describe('line label', () => {
  const base = { name: 'Halloween Gambit', lichessName: 'Four Knights Game: Halloween Gambit, Plasma Variation' };
  it('takes the family from the Lichess name, without a trailing Game', () => {
    expect(openingFamily(base)).toBe('Four Knights');
  });
  it('omits a family that only repeats the opening name', () => {
    expect(openingFamily({ name: 'Ruy Lopez', lichessName: 'Ruy Lopez: Closed' })).toBeNull();
    expect(openingFamily({ name: 'Italian Game', lichessName: 'Italian Game: Classical Variation' })).toBeNull();
    expect(openingFamily({ name: 'Caro-Kann Defence', lichessName: 'Caro-Kann Defense: Classical Variation' })).toBeNull();
  });
  it('reads ECO · family · line', () => {
    const { ctx } = mountExplore('halloween');
    const o = ctx.openings.find((x) => x.id === 'halloween')!;
    expect(lineLabel(o, o.main)).toBe('C47 · Four Knights · Main line');
    expect(lineLabel(o, o.sidelines[0])).toBe(`C47 · Four Knights · ${o.sidelines[0].name}`);
  });
});
