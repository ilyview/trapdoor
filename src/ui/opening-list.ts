import type { Opening, Side } from '../data/types';
import { progress, type Card } from '../srs/schedule';
import { h } from './dom';
import { renderProgress } from './progress';
import './opening-list.css';

export interface OpeningListOptions {
  now: number;
  /** Marks this opening's row as the current one. */
  currentId?: string | null;
  /** h2 on the home screen; a plain label in the rail so the page outline stays clean. */
  headingTag?: 'h2' | 'h3' | 'p';
  idPrefix: string;
}

const GROUPS: { side: Side; label: string }[] = [
  { side: 'white', label: 'White' },
  { side: 'black', label: 'Black' },
];

export function renderOpeningRow(o: Opening, cards: Record<string, Card>, opts: OpeningListOptions): HTMLElement {
  const p = progress(o, cards, opts.now);
  const current = o.id === opts.currentId;
  const link = h(
    'a',
    {
      class: `orow${current ? ' orow--current' : ''}`,
      href: `#/explore/${o.id}`,
      'aria-current': current ? 'true' : undefined,
      'data-opening': o.id,
    },
    h(
      'span',
      { class: 'orow__top' },
      h('span', { class: 'orow__name' }, o.name),
      o.advanced
        ? h('span', { class: 'chip', title: 'Advanced' }, h('span', { 'aria-hidden': 'true' }, 'Adv'), h('span', { class: 'sr-only' }, 'Advanced'))
        : null,
      h('span', { class: 'orow__count', 'aria-hidden': 'true' }, `${p.learned}/${p.total}`),
    ),
    renderProgress(p),
  );
  return h('li', {}, link);
}

/** Openings grouped White / Black, each row linking to its Explore route. */
export function renderOpeningGroups(
  openings: Opening[],
  cards: Record<string, Card>,
  opts: OpeningListOptions,
): HTMLElement {
  const wrap = h('div', { class: 'ogroups' });
  for (const g of GROUPS) {
    const list = openings.filter((o) => o.side === g.side);
    if (list.length === 0) continue;
    const id = `${opts.idPrefix}-${g.side}`;
    wrap.append(
      h(
        'section',
        { class: 'ogroup', 'aria-labelledby': id },
        h(opts.headingTag ?? 'p', { class: 't-label ogroup__label', id }, g.label),
        h('ul', { class: 'ogroup__list', role: 'list' }, ...list.map((o) => renderOpeningRow(o, cards, opts))),
      ),
    );
  }
  return wrap;
}
