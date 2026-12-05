import type { Promotion } from './types';

export interface PromotionOptions {
  /** Displayed column of the target square (0 = left edge). */
  col: number;
  /** True when the target square is on the top edge of the board as displayed. */
  fromTop: boolean;
  color: 'w' | 'b';
  pieceUrl: (code: string) => string;
}

export interface PromotionChooser {
  /** Closes the chooser as cancelled (no-op once closed). */
  cancel(): void;
}

const CHOICES: { piece: Promotion; name: string }[] = [
  { piece: 'q', name: 'queen' },
  { piece: 'n', name: 'knight' },
  { piece: 'r', name: 'rook' },
  { piece: 'b', name: 'bishop' },
];

/**
 * Opens the promotion chooser over `host` (the squares area, position: relative).
 * Four piece pictures stacked from the target square inward, queen nearest.
 * Escape or a tap outside cancels. `done` is called once, synchronously, with
 * the chosen piece or null.
 */
export function openPromotion(
  host: HTMLElement,
  opts: PromotionOptions,
  done: (choice: Promotion | null) => void,
): PromotionChooser {
  const scrim = document.createElement('div');
  scrim.className = 'tb-promo';
  scrim.style.setProperty('--tb-promo-col', String(opts.col));

  const menu = document.createElement('div');
  menu.className = `tb-promo__menu ${opts.fromTop ? 'tb-promo__menu--top' : 'tb-promo__menu--bottom'}`;
  menu.setAttribute('role', 'dialog');
  menu.setAttribute('aria-modal', 'true');
  menu.setAttribute('aria-label', 'Promote pawn to');
  scrim.append(menu);

  const colour = opts.color === 'w' ? 'white' : 'black';
  const buttons = CHOICES.map(({ piece, name }) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tb-promo__option';
    b.dataset.piece = piece;
    b.setAttribute('aria-label', `${colour} ${name}`);
    const img = document.createElement('img');
    img.src = opts.pieceUrl(`${opts.color}${piece.toUpperCase()}`);
    img.alt = '';
    img.draggable = false;
    b.append(img);
    menu.append(b);
    return b;
  });

  let open = true;

  const close = (v: Promotion | null) => {
    if (!open) return;
    open = false;
    document.removeEventListener('keydown', onKey, true);
    scrim.remove();
    done(v);
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close(null);
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
      if (i < 0) return;
      e.preventDefault();
      const step = (e.key === 'ArrowDown') === opts.fromTop ? 1 : -1;
      buttons[(i + step + buttons.length) % buttons.length].focus();
    }
  };

  scrim.addEventListener('pointerdown', (e) => {
    if (e.target === scrim) {
      e.preventDefault();
      close(null);
    }
  });
  // On touch screens the tap that opens the chooser (on the promotion square) is
  // followed by its own click, which lands on the option that just appeared under the
  // finger. Only accept a pointer click whose press started inside the menu; keyboard
  // and programmatic clicks (detail 0) always count.
  let pressed = false;
  menu.addEventListener('pointerdown', () => {
    pressed = true;
  });
  menu.addEventListener('click', (e) => {
    if (e.detail > 0 && !pressed) return;
    const b = (e.target as Element).closest<HTMLButtonElement>('button[data-piece]');
    if (b) close(b.dataset.piece as Promotion);
  });
  document.addEventListener('keydown', onKey, true);

  host.append(scrim);
  buttons[0].focus({ preventScroll: true });

  return { cancel: () => close(null) };
}
