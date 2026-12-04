import { afterEach, describe, expect, it } from 'vitest';
import { expandLine, fenAfter } from '../../src/data/expand';
import { moveLabel, mount, trapMarks } from '../../src/screens/explore';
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
    expect(el.querySelector<HTMLAnchorElement>('.explore__drill')!.getAttribute('href')).toBe('#/drill/italian');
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
    el.querySelector<HTMLButtonElement>('.mv[data-n="7"]')!.click();
    expect(cursor(el)).toBe(7);
    expect(current(el)).toBe('c3');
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

describe('explore lines', () => {
  it('a chip switches to the sideline at its first own ply and replaces the hash', () => {
    const { el, ctx } = mountExplore('italian');
    const lenBefore = history.length;
    const chip = [...el.querySelectorAll<HTMLButtonElement>('.linechip')].find((c) => c.textContent!.includes('Two Knights'))!;
    expect(chip.querySelector('.linechip__kicker')!.textContent).toBe('If they don’t play along');
    chip.click();

    const o = ctx.openings.find((x) => x.id === 'italian')!;
    const side = o.sidelines.find((l) => l.id === 'two-knights')!;
    expect(window.location.hash).toBe('#/explore/italian/two-knights');
    expect(history.length).toBe(lenBefore);
    expect(cursor(el)).toBe(side.branchPly + 1);
    expect(current(el)).toBe('Nf6');
    expect(fen(el)).toBe(fenAfter(expandLine(o, 'two-knights'), side.branchPly + 1));
    expect(el.querySelector('.explore__line')!.textContent).toBe(side.name);

    const backChip = el.querySelector<HTMLButtonElement>('.linechip--main')!;
    expect(backChip.textContent).toContain('Back to main line');
    backChip.click();
    expect(window.location.hash).toBe('#/explore/italian');
    expect(el.querySelector('.linechip--main')).toBeNull();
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

    expect(el.querySelector('.trapnote')).toBeNull();
    for (let i = 0; i < 6; i++) key('ArrowRight');
    expect(el.querySelector('.explore__move')!.textContent).toBe('3… d4');
    expect(el.querySelector('.trapnote__title')!.textContent).toBe('Trap: Lasker Trap');
    key('ArrowRight');
    expect(el.querySelector('.trapnote')).toBeNull();
  });

  it('shows the honesty note for the Halloween Gambit only', () => {
    const { el } = mountExplore('halloween');
    const note = el.querySelector('.explore__honesty')!;
    expect(note.textContent).toContain('objectively unsound');
    cleanup.pop()!();
    const italian = mountExplore('italian');
    expect(italian.el.querySelector('.explore__honesty')).toBeNull();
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
    expect(el.querySelector('.explore__line')!.textContent).toBe('White takes on d5: 3.cxd5');
    expect(el.querySelector('.linechip--main')).not.toBeNull();
  });
});

describe('moveLabel', () => {
  it('writes White and Black moves', () => {
    expect(moveLabel(6, 'Nxe5')).toBe('4. Nxe5');
    expect(moveLabel(9, 'd6')).toBe('5… d6');
  });
});
