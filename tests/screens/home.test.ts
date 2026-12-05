import { afterEach, describe, expect, it } from 'vitest';
import { dueSummary, listNames, upNext } from '../../src/app/due';
import { expandLine, fenAfter } from '../../src/data/expand';
import { mount } from '../../src/screens/home';
import { card, makeCtx, NOW } from '../helpers/ctx';

let cleanup: (() => void)[] = [];
afterEach(() => {
  for (const c of cleanup) c();
  cleanup = [];
  document.body.innerHTML = '';
  history.replaceState(null, '', '#/');
});

function mountHome(ctx: ReturnType<typeof makeCtx>) {
  const el = document.createElement('div');
  document.body.append(el);
  cleanup.push(mount(el, {}, ctx));
  return el;
}

const title = (el: HTMLElement) => el.querySelector('h1')!.textContent;
const cta = (el: HTMLElement) => el.querySelector<HTMLAnchorElement>('.home__cta, .home__link')!;
/** The gold buttons on the screen: there is exactly one. */
const golds = (el: HTMLElement) =>
  [...el.querySelectorAll<HTMLElement>('.btn--primary')].filter(
    (b) => !b.hidden && !(b.closest('.explore--due') && b.classList.contains('explore__next')),
  );

describe('home due count', () => {
  it('leaves the Najdorf out of the due count unless advanced openings are included', () => {
    const ctx = makeCtx([card('italian', 'main', -1), card('najdorf', 'main', -1)]);
    expect(dueSummary(ctx.state, ctx.openings, NOW).count).toBe(1);
    const el = mountHome(ctx);
    expect(title(el)).toBe('1 line due');

    const toggle = el.querySelector<HTMLInputElement>('input[role="switch"]')!;
    expect(toggle.checked).toBe(false);
    toggle.checked = true;
    toggle.dispatchEvent(new Event('change'));
    expect(ctx.state.settings.includeAdvanced).toBe(true);
    expect(ctx.saves).toBe(1);
    expect(title(el)).toBe('2 lines due');
  });

  it('shows nothing due when only the Najdorf is due and advanced is off', () => {
    const el = mountHome(makeCtx([card('najdorf', 'main', -2)]));
    expect(title(el)).toBe('Nothing due tonight');
  });

  it('gives minutes as ceil(N × 1.5) and names the openings', () => {
    const ctx = makeCtx([card('italian', 'main', -3), card('latvian', 'main', -1), card('italian', 'two-knights', -2), card('evans', 'main', 2)]);
    const s = dueSummary(ctx.state, ctx.openings, NOW);
    expect(s.count).toBe(3);
    expect(s.minutes).toBe(5);
    expect(s.openings.map((o) => o.id)).toEqual(['italian', 'latvian']);
    const el = mountHome(ctx);
    expect(el.querySelector('.home__sub')!.textContent).toBe('About 5 minutes across Italian Game and Latvian Gambit.');
  });

  it('labels the switch for assistive tech', () => {
    const el = mountHome(makeCtx());
    const toggle = el.querySelector<HTMLInputElement>('#include-advanced')!;
    const label = el.querySelector(`label[for="${toggle.id}"]`)!;
    expect(label.textContent).toContain('Include advanced openings (Najdorf)');
  });
});

describe('home actions and list', () => {
  it('offers Start drill when something is due', () => {
    const el = mountHome(makeCtx([card('evans', 'main', -1)]));
    expect(cta(el).getAttribute('href')).toBe('#/drill');
    expect(cta(el).textContent).toContain('Start drill');
  });

  it('the preview’s “Drill this line” drills the previewed line (I4)', () => {
    const el = mountHome(makeCtx([card('italian', 'two-knights', -1)]));
    expect(el.querySelector('.explore__drill')!.getAttribute('href')).toBe('#/drill/italian/two-knights');
  });

  it('offers the first not-yet-learned opening when nothing is due', () => {
    const ctx = makeCtx();
    const first = ctx.openings[0];
    const all = [first.main, ...first.sidelines].map((l) => card(first.id, l.id, 5));
    const el = mountHome(makeCtx(all));
    expect(cta(el).textContent).toContain('Explore this line');
    expect(cta(el).classList.contains('home__link')).toBe(true);
    expect(cta(el).getAttribute('href')).toBe(`#/explore/${ctx.openings[1].id}`);
  });

  it('the opening pill opens a sheet of openings grouped into White and Black rows linking to Explore', () => {
    const ctx = makeCtx();
    const el = mountHome(ctx);
    expect(el.querySelector('.ogroup')).toBeNull();
    el.querySelector<HTMLButtonElement>('.explore__picker')!.click();
    const sheet = document.querySelector<HTMLDialogElement>('dialog.sheet')!;
    expect(sheet.open).toBe(true);
    const groups = [...sheet.querySelectorAll('.ogroup')];
    expect(groups.map((g) => g.querySelector('h3')!.textContent)).toEqual(['White', 'Black']);
    const white = [...groups[0].querySelectorAll('a')].map((a) => a.getAttribute('href'));
    const black = [...groups[1].querySelectorAll('a')].map((a) => a.getAttribute('href'));
    expect(white).toEqual(ctx.openings.filter((o) => o.side === 'white').map((o) => `#/explore/${o.id}`));
    expect(black).toEqual(ctx.openings.filter((o) => o.side === 'black').map((o) => `#/explore/${o.id}`));
    expect(white).toHaveLength(6);
    expect(black).toHaveLength(5);
    // Choosing a row (or Close) closes the sheet and takes it out of the page.
    sheet.querySelector<HTMLButtonElement>('.sheet__close')!.click();
    expect(document.querySelector('dialog.sheet')).toBeNull();
  });

  it('tags the Najdorf as advanced and gives every row a progress text equivalent', () => {
    const el = mountHome(makeCtx([card('italian', 'main', -1)]));
    el.querySelector<HTMLButtonElement>('.explore__picker')!.click();
    const sheet = document.querySelector('dialog.sheet')!;
    const najdorf = sheet.querySelector('a[href="#/explore/najdorf"]')!;
    expect(najdorf.textContent).toContain('Advanced');
    const italian = sheet.querySelector('a[href="#/explore/italian"] [role="img"]')!;
    expect(italian.getAttribute('aria-label')).toMatch(/^1 of \d+ lines learned, 1 due, 0 mastered$/);
  });

  it('has exactly one h1 and cleans up on unmount', () => {
    const el = document.createElement('div');
    const un = mount(el, {}, makeCtx());
    expect(el.querySelectorAll('h1')).toHaveLength(1);
    un();
    expect(el.children).toHaveLength(0);
  });
});

describe('home: the up-next stage', () => {
  const stage = (el: HTMLElement) => el.querySelector<HTMLElement>('.explore--home')!;
  const fen = (el: HTMLElement) => el.querySelector<HTMLElement>('.tb-board')!.dataset.fen;

  it('previews the most overdue line on Explore’s stage and sends the main action to Drill', () => {
    const ctx = makeCtx([card('latvian', 'main', -1), card('italian', 'two-knights', -3)]);
    const el = mountHome(ctx);
    expect(upNext(ctx.state, ctx.openings, NOW)).toMatchObject({ lineId: 'two-knights', due: true });
    expect(stage(el).dataset.opening).toBe('italian');
    // The comp's panel: ECO label naming the line, the opening name (under Home's h1), Back / Next.
    expect(el.querySelector('.explore__label')!.textContent).toContain('Two Knights');
    expect(el.querySelector('h2.explore__title .explore__name')!.textContent).toBe('Italian Game');
    // Something due: Start drill is the one gold action (Next move is outlined by .explore--due).
    expect(stage(el).classList.contains('explore--due')).toBe(true);
    expect(golds(el)).toEqual([el.querySelector('.home__cta')]);
    // The main action and the settings row sit at the panel's foot (the stage keeps only board and words).
    expect(el.querySelector('.explore__panel .home__cta')!.getAttribute('href')).toBe('#/drill');
    expect(el.querySelector('.explore__panel #include-advanced')).not.toBeNull();
    expect(el.querySelector('.explore__stage #include-advanced')).toBeNull();
    // No kicker: the old "Up next · …" label is gone.
    expect(el.textContent).not.toMatch(/Up next|First up|Tonight ·/i);
  });

  it('with nothing due, previews the next line to learn and sends the main action to Explore', () => {
    const ctx = makeCtx();
    const el = mountHome(ctx);
    const o = ctx.openings[0];
    expect(stage(el).dataset.opening).toBe(o.id);
    // Nothing due: Next move is the one gold action; Explore is a quiet link.
    expect(stage(el).classList.contains('explore--due')).toBe(false);
    expect(golds(el)).toEqual([el.querySelector('.explore__next')]);
    expect(el.querySelector('.home__cta')).toBeNull();
    expect(cta(el).classList.contains('home__link')).toBe(true);
    expect(cta(el).getAttribute('href')).toBe(`#/explore/${o.id}`);
    // The idea under the board is the opening's one-paragraph summary at the start.
    expect(el.querySelector('.explore__idea')!.textContent).toBe(o.summary);
  });

  it('starts in shadow with the first move’s piece lit, and Next steps through the line in place', () => {
    const ctx = makeCtx();
    const el = mountHome(ctx);
    const o = ctx.openings[0];
    const main = expandLine(o, o.main.id);
    const board = el.querySelector<HTMLElement>('.tb-board')!;
    expect(board.classList.contains('tb-board--spot')).toBe(true);
    expect(board.dataset.focus).toBe('d2'); // 1. d4
    el.querySelector<HTMLButtonElement>('.explore__next')!.click();
    expect(stage(el).dataset.n).toBe('1');
    expect(fen(el)).toBe(fenAfter(main, 1));
    expect(el.querySelector('.explore__move')!.textContent).toBe('1. d4');
    expect(board.dataset.focus).toBeUndefined();
    // In place: Home's route does not change.
    expect(window.location.hash).toBe('#/');
  });

  it('switching the advanced setting re-renders the stage and keeps focus on the switch', () => {
    const ctx = makeCtx([card('najdorf', 'main', -2)]);
    const el = mountHome(ctx);
    expect(title(el)).toBe('Nothing due tonight');
    const toggle = el.querySelector<HTMLInputElement>('#include-advanced')!;
    toggle.focus();
    toggle.checked = true;
    toggle.dispatchEvent(new Event('change'));
    expect(title(el)).toBe('1 line due');
    expect(stage(el).dataset.opening).toBe('najdorf');
    expect(document.activeElement).toBe(toggle);
  });
});

describe('listNames', () => {
  it('joins names in plain English', () => {
    expect(listNames(['A'])).toBe('A');
    expect(listNames(['A', 'B'])).toBe('A and B');
    expect(listNames(['A', 'B', 'C'])).toBe('A, B and C');
    expect(listNames(['A', 'B', 'C', 'D', 'E'])).toBe('A, B, C and 2 more');
  });
});
