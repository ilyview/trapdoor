import { Chess } from 'chess.js';
import type { AppContext, ScreenParams } from '../app/context';
import { createSvgBoard } from '../board/svg-board';
import { findOpening, notFound, placeholder } from './placeholder';

/** Placeholder until the Explore task: the opening's position after its first main-line move. */
export function mount(el: HTMLElement, params: ScreenParams, ctx: AppContext): () => void {
  const o = findOpening(ctx, params.openingId);
  if (!o) {
    const root = notFound('Explore', params.openingId ?? '');
    el.append(root);
    return () => root.remove();
  }
  const { root, boardHost } = placeholder({ mode: `${o.eco} · Explore`, title: o.name, withBoard: true });
  el.append(root);
  const board = createSvgBoard(boardHost!);
  board.setOrientation(o.side);
  const g = new Chess();
  const first = o.main.moves[0] ? g.move(o.main.moves[0].san) : null;
  void board.setPosition(g.fen(), { lastMove: first ? [first.from, first.to] : undefined, animate: false });
  return () => {
    board.destroy();
    root.remove();
  };
}
