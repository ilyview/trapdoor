import type { AppContext, ScreenParams } from '../app/context';
import { aboutMinutes, dueSummary, linesDue, listNames, upNext } from '../app/due';
import { h } from '../ui/dom';
import '../ui/home.css';
import { createLineView, findLine, type LineView } from './explore';

/**
 * Home: the comp's stage for the up-next line (the most overdue line, or the next one
 * to learn), rendered by Explore's line view, so Next steps through it in place.
 * Desktop: the rail carries the due card, so the due line is the page's (visually
 * hidden) h1. Phone: the board first, its idea, then the due line. One gold action on
 * both: Start drill when something is due (Next move is then outlined), else Next move,
 * with a quiet link to the line in Explore. The opening list is the sheet behind
 * the opening pill; the advanced-openings switch is a small settings row at the foot.
 */
export function mount(el: HTMLElement, _params: ScreenParams, ctx: AppContext): () => void {
  let view: LineView | null = null;
  const root = h('div', { class: 'home' });

  const toggle = h('input', {
    type: 'checkbox',
    role: 'switch',
    class: 'switch__input',
    id: 'include-advanced',
    checked: ctx.state.settings.includeAdvanced,
  });
  const settings = h(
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
  );

  function render(): void {
    const s = dueSummary(ctx.state, ctx.openings, ctx.now());
    const t = upNext(ctx.state, ctx.openings, ctx.now());
    const o = t.opening;
    const line = findLine(o, t.lineId) ?? o.main;

    const title = h('h1', { class: 'home__title', id: 'home-title', tabindex: -1 }, t.due ? linesDue(s.count) : 'Nothing due tonight');
    const sub = t.due
      ? h('p', { class: 'home__sub' }, `${aboutMinutes(s.minutes).replace(/^a/, 'A')} across ${listNames(s.openings.map((x) => x.name))}.`)
      : null;
    const arrow = () => h('span', { class: 'btn__arrow', 'aria-hidden': 'true' }, '→');
    // One gold action per screen: Start drill when something is due (Next move then steps
    // the preview quietly); otherwise Next move is the gold one and the full Explore view
    // of the line is a quiet link.
    const action = t.due
      ? h('a', { class: 'btn btn--primary home__cta', href: '#/drill' }, 'Start drill', arrow())
      : h('a', { class: 'home__link', href: `#/explore/${o.id}${line.id === o.main.id ? '' : `/${line.id}`}` }, 'Explore this line', arrow());
    const due = h('section', { class: 'home__due', 'aria-labelledby': 'home-title' }, title, sub);

    const focused = document.activeElement === toggle;
    view?.destroy();
    view = createLineView(o, line, ctx, { variant: 'home', panelFoot: [due, action, settings] });
    view.root.classList.toggle('explore--due', t.due);
    root.replaceChildren(view.root);
    if (focused) toggle.focus({ preventScroll: true });
  }

  toggle.addEventListener('change', () => {
    ctx.state.settings.includeAdvanced = toggle.checked;
    ctx.save();
    render();
  });

  render();
  el.append(root);

  return () => {
    view?.destroy();
    view = null;
    root.remove();
  };
}
