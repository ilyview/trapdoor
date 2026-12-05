import type { AppContext } from '../app/context';
import { h } from './dom';
import { renderOpeningGroups } from './opening-list';
import './sheet.css';

/**
 * The phone's opening rail: a bottom sheet with the openings grouped White / Black.
 * Opened from the opening pill ("Italian Game ⌄") on Home, Explore and Drill; a row
 * leads to that opening's Explore route and closes the sheet. Escape, the close
 * button or a tap on the backdrop closes it too. The sheet leaves the DOM when closed.
 */
export function openOpeningSheet(ctx: AppContext, currentId: string | null, opener?: HTMLElement): HTMLDialogElement {
  document.querySelector<HTMLDialogElement>('dialog.sheet')?.close();
  const close = h('button', { type: 'button', class: 'sheet__close' }, 'Close');
  const sheet = h(
    'dialog',
    { class: 'sheet', 'aria-labelledby': 'sheet-title' },
    h(
      'div',
      { class: 'sheet__panel' },
      h('span', { class: 'sheet__grip', 'aria-hidden': 'true' }),
      h('header', { class: 'sheet__head' }, h('h2', { class: 'sheet__title', id: 'sheet-title' }, 'Openings'), close),
      h(
        'nav',
        { class: 'sheet__list', 'aria-label': 'Openings' },
        renderOpeningGroups(ctx.openings, ctx.state.cards, { now: ctx.now(), currentId, headingTag: 'h3', idPrefix: 'sheet' }),
      ),
    ),
  ) as HTMLDialogElement;

  const dismiss = () => {
    if (sheet.open) sheet.close();
    else sheet.remove();
  };
  close.addEventListener('click', dismiss);
  // A tap on the backdrop lands on the dialog itself (the panel covers everything else).
  sheet.addEventListener('click', (e) => {
    if (e.target === sheet) dismiss();
    else if ((e.target as HTMLElement).closest('a[href]')) dismiss();
  });
  sheet.addEventListener('close', () => {
    sheet.remove();
    if (opener?.isConnected) opener.focus({ preventScroll: true });
  });
  window.addEventListener('hashchange', dismiss, { once: true });

  document.body.append(sheet);
  if (typeof sheet.showModal === 'function') sheet.showModal();
  else sheet.setAttribute('open', '');
  sheet.querySelector<HTMLElement>('.orow--current, .orow')?.focus({ preventScroll: true });
  return sheet;
}

/**
 * The opening pill: the opening's name with a chevron, opening the sheet. Phone only;
 * on desktop the rail lists the openings and the title is plain text (`.explore__name`).
 */
export function openingPicker(ctx: AppContext, currentId: () => string | null): { button: HTMLButtonElement; name: HTMLElement } {
  const name = h('span', { class: 'explore__picker-name' });
  const button = h(
    'button',
    { type: 'button', class: 'explore__picker', 'aria-haspopup': 'dialog', title: 'Choose another opening' },
    name,
    h('span', { class: 'explore__chevron', 'aria-hidden': 'true' }),
  );
  button.addEventListener('click', () => openOpeningSheet(ctx, currentId(), button));
  return { button, name };
}
