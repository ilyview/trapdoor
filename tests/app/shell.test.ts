import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MountFn } from '../../src/app/context';
import { parseRoute } from '../../src/app/router';
import { createShell, type Shell } from '../../src/app/shell';
import { card, makeCtx } from '../helpers/ctx';

const stub = (name: string): MountFn => (el, params) => {
  const h1 = document.createElement('h1');
  h1.textContent = `${name}:${params.openingId ?? ''}`;
  el.append(h1);
  return () => h1.remove();
};
const screens = { home: stub('home'), explore: stub('explore'), drill: stub('drill'), traps: stub('traps') };

let shells: Shell[] = [];
afterEach(() => {
  for (const s of shells) s.destroy();
  shells = [];
  document.body.innerHTML = '';
  vi.useRealTimers();
});

function boot(ctx = makeCtx()) {
  const root = document.createElement('div');
  document.body.append(root);
  const shell = createShell(root, ctx, screens);
  shells.push(shell);
  return { root, shell, ctx };
}

const current = (root: HTMLElement, sel: string) =>
  [...root.querySelectorAll(`${sel} [aria-current="page"]`)].map((a) => a.textContent);

describe('shell', () => {
  it('mounts the routed screen and marks the active tab', () => {
    const { root, shell } = boot();
    shell.show(parseRoute('#/drill/latvian'));
    expect(root.querySelector('.view:not(.view--leaving) h1')!.textContent).toBe('drill:latvian');
    expect(current(root, '.seg')).toEqual(['Drill']);
    expect(current(root, '.tabbar')).toEqual(['Drill']);
    shell.show(parseRoute('#/'));
    expect(current(root, '.tabbar')).toEqual(['Home']);
    expect(root.querySelectorAll('.view:not(.view--leaving)')).toHaveLength(1);
  });

  it('ignores a repeat of the same route', () => {
    let mounts = 0;
    const root = document.createElement('div');
    const shell = createShell(root, makeCtx(), { ...screens, home: (el) => (mounts++, () => el.replaceChildren()) });
    shells.push(shell);
    shell.show(parseRoute('#'));
    shell.show(parseRoute('#/'));
    expect(mounts).toBe(1);
  });

  it('remembers the current opening from the route; on Home it is the up-next opening', () => {
    const { root, shell } = boot();
    expect(shell.currentOpening).toBe('italian');
    shell.show(parseRoute('#/'));
    // Home's stage previews the up-next line (nothing learned yet: the first opening), and
    // the mode tabs lead on from it, Explore lit as the current item.
    expect(shell.currentOpening).toBe('accelerated-london');
    expect(root.querySelector('.seg a')!.getAttribute('href')).toBe('#/explore/accelerated-london');
    expect(root.querySelector('.seg a')!.getAttribute('aria-current')).toBe('true');
    shell.show(parseRoute('#/explore/latvian'));
    shell.show(parseRoute('#/drill'));
    expect(shell.currentOpening).toBe('latvian');
    expect([...root.querySelectorAll('.tabbar a')].map((a) => a.getAttribute('href'))).toEqual([
      '#/',
      '#/explore/latvian',
      '#/drill/latvian',
      '#/traps/latvian',
    ]);
    shell.show(parseRoute('#/explore/nope'));
    expect(shell.currentOpening).toBe('latvian');
    expect(root.querySelector('.view:not(.view--leaving) h1')!.textContent).toBe('explore:nope');
  });

  it('shows the due card with minutes, or a calm empty state', () => {
    const ctx = makeCtx([card('italian', 'main', -1), card('evans', 'main', -1), card('latvian', 'main', -1)]);
    const { root, shell } = boot(ctx);
    shell.show(parseRoute('#/'));
    expect(root.querySelector('.duecard')!.textContent).toBe('3 lines due · about 5 minutes tonight');
    ctx.state.cards = {};
    shell.refresh();
    // The comp's type: "Nothing due" at the count's size, a small muted line under it.
    expect(root.querySelector('.duecard .duecard__count')!.textContent).toBe('Nothing due');
    expect(root.querySelector('.duecard .duecard__detail')!.textContent).toBe('explore something new tonight');
  });

  it('shows a notice once as a status toast, clears it, and auto-dismisses after 5 s', () => {
    vi.useFakeTimers();
    const ctx = makeCtx([], { notice: 'Your saved progress could not be read, so it was reset.' });
    const { root } = boot(ctx);
    const toast = root.querySelector('[role="status"]')!;
    expect(toast.textContent).toContain('could not be read');
    expect(ctx.state.notice).toBeUndefined();
    vi.advanceTimersByTime(4999);
    expect(root.querySelector('[role="status"]')).not.toBeNull();
    vi.advanceTimersByTime(1);
    expect(root.querySelector('[role="status"]')).toBeNull();
  });

  it('lets the toast be dismissed', () => {
    const { root } = boot(makeCtx([], { notice: 'Saving is not available.' }));
    root.querySelector<HTMLButtonElement>('.toast button')!.click();
    expect(root.querySelector('[role="status"]')).toBeNull();
  });

  it('marks the current opening in the rail only off the home screen', () => {
    const { root, shell } = boot();
    shell.show(parseRoute('#/'));
    expect(root.querySelector('.rail [aria-current]')).toBeNull();
    shell.show(parseRoute('#/traps/albin'));
    expect(root.querySelector('.rail [aria-current]')!.getAttribute('href')).toBe('#/explore/albin');
  });
});
