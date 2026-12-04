import type { AppContext, ScreenParams } from '../app/context';
import { findOpening, notFound, placeholder } from './placeholder';

/** Placeholder until the Drill task. */
export function mount(el: HTMLElement, params: ScreenParams, ctx: AppContext): () => void {
  const o = findOpening(ctx, params.openingId);
  const root =
    params.openingId && !o
      ? notFound('Drill', params.openingId)
      : placeholder({ mode: 'Drill', title: o ? o.name : 'Tonight’s drill' }).root;
  el.append(root);
  return () => root.remove();
}
