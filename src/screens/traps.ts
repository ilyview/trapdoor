import type { AppContext, ScreenParams } from '../app/context';
import { findOpening, notFound, placeholder } from './placeholder';

/** Placeholder until the Gambit Room task. */
export function mount(el: HTMLElement, params: ScreenParams, ctx: AppContext): () => void {
  const o = findOpening(ctx, params.openingId);
  const root =
    params.openingId && !o
      ? notFound('Gambit Room', params.openingId)
      : placeholder({ mode: 'Gambit Room', title: o ? o.name : 'The Gambit Room' }).root;
  el.append(root);
  return () => root.remove();
}
