import { Chess } from 'chess.js';
import type { AppContext, ScreenParams } from '../app/context';
import { aboutMinutes, dueSummary, linesDue, listNames, nextToLearn } from '../app/due';
import { createSvgBoard } from '../board/svg-board';
import type { BoardView } from '../board/types';
import { expandLine } from '../data/expand';
import type { Opening } from '../data/types';
import { h } from '../ui/dom';
import { renderOpeningGroups } from '../ui/opening-list';
import '../ui/home.css';

/** How many plies of the line the preview board shows. */
const PREVIEW_PLIES = 6;

function previewPosition(o: Opening, lineId: string): { fen: string; lastMove?: [string, string] } {
  let plies;
  try {
    plies = expandLine(o, lineId);
  } catch {
    plies = o.main.moves;
  }
  const line = o.sidelines.find((l) => l.id === lineId);
  const n = Math.min(plies.length, Math.max(PREVIEW_PLIES, (line?.branchPly ?? 0) + 1));
  const g = new Chess();
  let last: [string, string] | undefined;
  for (let i = 0; i < n; i++) {
    const m = g.move(plies[i].san);
    last = [m.from, m.to];
  }
  return { fen: g.fen(), lastMove: last };
}

function lineName(o: Opening, lineId: string): string {
  if (o.main.id === lineId) return o.main.name;
  return o.sidelines.find((l) => l.id === lineId)?.name ?? o.main.name;
}

export function mount(el: HTMLElement, _params: ScreenParams, ctx: AppContext): () => void {
  let board: BoardView | null = null;

  const hero = h('section', { class: 'home__hero', 'aria-labelledby': 'home-title' });
  const root = h(
    'div',
    { class: 'home' },
    h('header', { class: 'home__brand' }, h('p', { class: 'wordmark' }, 'Trapdoor')),
    hero,
  );

  function renderHero(): void {
    board?.destroy();
    board = null;
    const s = dueSummary(ctx.state, ctx.openings, ctx.now());
    const next = nextToLearn(ctx.state, ctx.openings, ctx.now());
    const target = s.first ?? { opening: next, lineId: next.main.id };
    const o = target.opening;

    const title = h('h1', { class: 'home__title', id: 'home-title', tabindex: -1 }, s.count > 0 ? linesDue(s.count) : 'Nothing due');
    const sub = h(
      'p',
      { class: 'home__sub' },
      s.count > 0
        ? `${aboutMinutes(s.minutes).replace(/^a/, 'A')} across ${listNames(s.openings.map((x) => x.name))}.`
        : `Explore something new: ${o.name} is next.`,
    );
    const action =
      s.count > 0
        ? h('a', { class: 'btn btn--primary home__cta', href: '#/drill' }, 'Start drill', h('span', { class: 'btn__arrow', 'aria-hidden': 'true' }, '→'))
        : h(
            'a',
            { class: 'btn btn--primary home__cta', href: `#/explore/${o.id}` },
            'Explore an opening',
            h('span', { class: 'btn__arrow', 'aria-hidden': 'true' }, '→'),
          );

    // Desktop shows the first line on a lit board; on a phone the list is the content.
    const boardHost = h('div', { class: 'home__board', inert: true, 'aria-hidden': 'true' });
    const preview = h(
      'figure',
      { class: 'home__preview' },
      boardHost,
      h(
        'figcaption',
        { class: 'home__caption' },
        h('span', { class: 't-label home__caption-label' }, `${s.count > 0 ? 'First up' : 'Up next'} · ${o.name} · ${lineName(o, target.lineId)}`),
        h('span', { class: 'home__summary' }, o.summary),
      ),
    );

    hero.replaceChildren(
      h('p', { class: 't-label home__eyebrow' }, 'Tonight'),
      title,
      sub,
      preview,
      action,
    );

    board = createSvgBoard(boardHost);
    board.setOrientation(o.side);
    const pos = previewPosition(o, target.lineId);
    void board.setPosition(pos.fen, { lastMove: pos.lastMove, animate: false });
  }

  const toggle = h('input', {
    type: 'checkbox',
    role: 'switch',
    class: 'switch__input',
    id: 'include-advanced',
    checked: ctx.state.settings.includeAdvanced,
  });
  toggle.addEventListener('change', () => {
    ctx.state.settings.includeAdvanced = toggle.checked;
    ctx.save();
    renderHero();
  });

  root.append(
    h(
      'section',
      { class: 'home__openings', 'aria-label': 'Openings' },
      renderOpeningGroups(ctx.openings, ctx.state.cards, { now: ctx.now(), headingTag: 'h2', idPrefix: 'home' }),
    ),
    h(
      'section',
      { class: 'home__settings', 'aria-label': 'Settings' },
      h(
        'label',
        { class: 'switch', for: 'include-advanced' },
        toggle,
        h('span', { class: 'switch__track', 'aria-hidden': 'true' }, h('span', { class: 'switch__thumb' })),
        h(
          'span',
          { class: 'switch__text' },
          h('span', { class: 'switch__title' }, 'Include advanced openings (Najdorf)'),
          h('span', { class: 'switch__hint' }, 'Counts its lines in what is due tonight.'),
        ),
      ),
    ),
  );

  renderHero();
  el.append(root);

  return () => {
    board?.destroy();
    board = null;
    root.remove();
  };
}
