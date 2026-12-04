import { afterEach, describe, expect, it } from 'vitest';
import { dueSummary, listNames } from '../../src/app/due';
import { mount } from '../../src/screens/home';
import { card, makeCtx, NOW } from '../helpers/ctx';

let cleanup: (() => void)[] = [];
afterEach(() => {
  for (const c of cleanup) c();
  cleanup = [];
  document.body.innerHTML = '';
});

function mountHome(ctx: ReturnType<typeof makeCtx>) {
  const el = document.createElement('div');
  document.body.append(el);
  cleanup.push(mount(el, {}, ctx));
  return el;
}

const title = (el: HTMLElement) => el.querySelector('h1')!.textContent;
const cta = (el: HTMLElement) => el.querySelector<HTMLAnchorElement>('.home__cta')!;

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
    expect(title(el)).toBe('Nothing due');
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

  it('offers the first not-yet-learned opening when nothing is due', () => {
    const ctx = makeCtx();
    const first = ctx.openings[0];
    const all = [first.main, ...first.sidelines].map((l) => card(first.id, l.id, 5));
    const el = mountHome(makeCtx(all));
    expect(cta(el).textContent).toContain('Explore an opening');
    expect(cta(el).getAttribute('href')).toBe(`#/explore/${ctx.openings[1].id}`);
  });

  it('groups openings into White and Black rows linking to Explore', () => {
    const ctx = makeCtx();
    const el = mountHome(ctx);
    const groups = [...el.querySelectorAll('.home__openings .ogroup')];
    expect(groups.map((g) => g.querySelector('h2')!.textContent)).toEqual(['White', 'Black']);
    const white = [...groups[0].querySelectorAll('a')].map((a) => a.getAttribute('href'));
    const black = [...groups[1].querySelectorAll('a')].map((a) => a.getAttribute('href'));
    expect(white).toEqual(ctx.openings.filter((o) => o.side === 'white').map((o) => `#/explore/${o.id}`));
    expect(black).toEqual(ctx.openings.filter((o) => o.side === 'black').map((o) => `#/explore/${o.id}`));
    expect(white).toHaveLength(6);
    expect(black).toHaveLength(5);
  });

  it('tags the Najdorf as advanced and gives every row a progress text equivalent', () => {
    const el = mountHome(makeCtx([card('italian', 'main', -1)]));
    const najdorf = el.querySelector('a[href="#/explore/najdorf"]')!;
    expect(najdorf.textContent).toContain('Advanced');
    const italian = el.querySelector('a[href="#/explore/italian"] [role="img"]')!;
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

describe('listNames', () => {
  it('joins names in plain English', () => {
    expect(listNames(['A'])).toBe('A');
    expect(listNames(['A', 'B'])).toBe('A and B');
    expect(listNames(['A', 'B', 'C'])).toBe('A, B and C');
    expect(listNames(['A', 'B', 'C', 'D', 'E'])).toBe('A, B, C and 2 more');
  });
});
