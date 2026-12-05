import { h } from '../ui/dom';
import { renderOpeningGroups } from '../ui/opening-list';
import '../ui/shell.css';
import type { AppContext, MountFn } from './context';
import { aboutMinutes, dueSummary, linesDue, nextToLearn, upNext } from './due';
import type { Route, RouteName } from './router';

export const DEFAULT_OPENING = 'italian';
const TOAST_MS = 5000;
/** Exit animations run at this fraction of the enter duration (design/tokens.json motion.exit-factor). */
const EXIT_FACTOR = 0.65;

export interface Shell {
  show(route: Route): void;
  /** Re-render the rail and due card from `ctx.state` (called after every save). */
  refresh(): void;
  readonly currentOpening: string;
  destroy(): void;
}

type ModeName = Exclude<RouteName, 'home'>;
const MODES: { name: ModeName; label: string }[] = [
  { name: 'explore', label: 'Explore' },
  { name: 'drill', label: 'Drill' },
  { name: 'traps', label: 'Gambit Room' },
];

function panelMs(): number {
  const v = getComputedStyle(document.documentElement).getPropertyValue('--motion-panel-duration').trim();
  const n = parseFloat(v);
  if (!Number.isFinite(n)) return 0;
  return v.endsWith('ms') ? n : v.endsWith('s') ? n * 1000 : n;
}

/**
 * The persistent frame. Desktop (≥ 1024 px): opening rail on the left with the due
 * card at its foot, segmented mode tabs above the stage. Phone: content first and a
 * bottom tab bar. Routed screens crossfade inside the stage.
 */
export function createShell(root: HTMLElement, ctx: AppContext, screens: Record<RouteName, MountFn>): Shell {
  let current = DEFAULT_OPENING;
  let route: Route | null = null;
  let view: { el: HTMLElement; unmount: () => void } | null = null;
  const leaving = new Set<() => void>();
  const timers = new Set<number>();
  const later = (fn: () => void, ms: number) => {
    const t = window.setTimeout(() => {
      timers.delete(t);
      fn();
    }, ms);
    timers.add(t);
  };

  const railList = h('nav', { class: 'rail__list', 'aria-label': 'Openings' });
  const dueSlot = h('div', { class: 'rail__due' });
  const rail = h(
    'aside',
    { class: 'rail' },
    h('a', { class: 'wordmark rail__brand', href: '#/' }, 'Trapdoor'),
    railList,
    dueSlot,
  );
  const tabs = h('nav', { class: 'seg', 'aria-label': 'Mode' });
  const views = h('div', { class: 'stage__views' });
  const stage = h('main', { class: 'stage', id: 'main' }, h('div', { class: 'stage__tabs' }, tabs), views);
  const tabbar = h('nav', { class: 'tabbar', 'aria-label': 'Sections' });
  const toasts = h('div', { class: 'toasts' });
  const frame = h('div', { class: 'shell' }, rail, stage, tabbar, toasts);
  root.replaceChildren(frame);

  const modeHref = (m: ModeName) => `#/${m}/${encodeURIComponent(current)}`;

  function renderNav(): void {
    const active = route?.name ?? 'home';
    frame.classList.toggle('shell--home', active === 'home');
    frame.dataset.route = active;
    // Home's stage is Explore's view of the up-next line: the tabs lead on from that
    // opening, and Explore is lit as the current item (the page itself is Home).
    if (active === 'home') current = upNext(ctx.state, ctx.openings, ctx.now()).opening.id;
    const lit = (m: ModeName) => (active === m ? 'page' : active === 'home' && m === 'explore' ? 'true' : undefined);
    tabs.replaceChildren(
      ...MODES.map((m) => h('a', { class: 'seg__tab', href: modeHref(m.name), 'aria-current': lit(m.name) }, m.label)),
    );
    tabbar.replaceChildren(
      h('a', { class: 'tabbar__item', href: '#/', 'aria-current': active === 'home' ? 'page' : undefined }, 'Home'),
      ...MODES.map((m) =>
        h('a', { class: 'tabbar__item', href: modeHref(m.name), 'aria-current': active === m.name ? 'page' : undefined }, m.label),
      ),
    );
  }

  function renderRail(): void {
    const now = ctx.now();
    railList.replaceChildren(
      renderOpeningGroups(ctx.openings, ctx.state.cards, {
        now,
        currentId: route && route.name !== 'home' ? current : null,
        headingTag: 'p',
        idPrefix: 'rail',
      }),
    );
    const s = dueSummary(ctx.state, ctx.openings, now);
    if (s.count > 0) {
      dueSlot.replaceChildren(
        h(
          'a',
          { class: 'duecard', href: '#/drill' },
          h('span', { class: 'duecard__count' }, linesDue(s.count)),
          h('span', { class: 'sr-only' }, ' · '),
          h('span', { class: 'duecard__detail' }, `${aboutMinutes(s.minutes)} tonight`),
        ),
      );
    } else {
      const next = nextToLearn(ctx.state, ctx.openings, now);
      dueSlot.replaceChildren(
        h(
          'a',
          { class: 'duecard duecard--calm', href: `#/explore/${next.id}` },
          h('span', { class: 'duecard__count' }, 'Nothing due'),
          h('span', { class: 'sr-only' }, ' · '),
          h('span', { class: 'duecard__detail' }, 'explore something new tonight'),
        ),
      );
    }
  }

  function refresh(): void {
    renderNav();
    renderRail();
  }

  function showNotice(): void {
    const text = ctx.state.notice;
    if (!text) return;
    delete ctx.state.notice;
    const close = h('button', { type: 'button', class: 'toast__close' }, 'Dismiss');
    const toast = h('div', { class: 'toast', role: 'status' }, h('p', { class: 'toast__text' }, text), close);
    const dismiss = () => toast.remove();
    close.addEventListener('click', dismiss);
    toasts.append(toast);
    later(dismiss, TOAST_MS);
  }

  function show(next: Route): void {
    const first = route === null;
    if (route && route.name === next.name && JSON.stringify(route.params) === JSON.stringify(next.params)) return;
    const id = next.params.openingId;
    if (id && ctx.openings.some((o) => o.id === id)) current = id;
    route = next;
    refresh();

    const old = view;
    if (old) {
      old.el.classList.add('view--leaving');
      old.el.setAttribute('aria-hidden', 'true');
      old.el.inert = true;
      const done = () => {
        leaving.delete(done);
        old.unmount();
        old.el.remove();
      };
      leaving.add(done);
      const ms = panelMs() * EXIT_FACTOR;
      if (ms > 0) later(done, ms);
      else done();
    }
    const el = h('div', { class: 'view', 'data-route': next.name });
    views.append(el);
    view = { el, unmount: screens[next.name](el, next.params, ctx) };

    if (!first) {
      window.scrollTo({ top: 0 });
      el.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true });
    }
  }

  showNotice();

  return {
    show,
    refresh,
    get currentOpening() {
      return current;
    },
    destroy() {
      for (const t of timers) clearTimeout(t);
      timers.clear();
      for (const done of [...leaving]) done();
      view?.unmount();
      view = null;
      frame.remove();
    },
  };
}
