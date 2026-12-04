import type { AppContext } from '../app/context';
import type { Opening } from '../data/types';
import { h } from '../ui/dom';
import '../ui/placeholder.css';

export function findOpening(ctx: AppContext, id: string | undefined): Opening | undefined {
  return id ? ctx.openings.find((o) => o.id === id) : undefined;
}

/**
 * Shared frame for the screens later tasks replace: a mode label, the h1 and a
 * "Coming next" line, with an optional board slot above them.
 */
export function placeholder(opts: { mode: string; title: string; note?: string; withBoard?: boolean }): {
  root: HTMLElement;
  boardHost: HTMLElement | null;
} {
  const boardHost = opts.withBoard ? h('div', { class: 'ph__board' }) : null;
  const root = h(
    'div',
    { class: `ph${boardHost ? ' ph--board' : ''}` },
    boardHost,
    h(
      'div',
      { class: 'ph__text' },
      h('p', { class: 't-label ph__mode' }, opts.mode),
      h('h1', { class: 'ph__title', tabindex: -1 }, opts.title),
      h('p', { class: 'ph__note' }, opts.note ?? 'Coming next'),
    ),
  );
  return { root, boardHost };
}

export function notFound(mode: string, id: string): HTMLElement {
  const { root } = placeholder({ mode, title: 'Opening not found', note: `There is no opening called “${id}”.` });
  root.querySelector('.ph__text')?.append(h('a', { class: 'btn btn--secondary ph__back', href: '#/' }, 'Back to home'));
  return root;
}
