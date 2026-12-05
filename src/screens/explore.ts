import { Chess } from 'chess.js';
import type { AppContext, ScreenParams } from '../app/context';
import { parseRoute } from '../app/router';
import { createSvgBoard } from '../board/svg-board';
import { expandLine } from '../data/expand';
import type { Arrow, Glyph, Line, Opening, Ply, Trap } from '../data/types';
import { h } from '../ui/dom';
import { openingPicker } from '../ui/sheet';
import '../ui/explore.css';
import { findOpening, placeholder } from './placeholder';

/** Horizontal travel (px) that counts as a swipe on the board. */
export const SWIPE_PX = 40;
/** A trap is marked once it shares at least this many plies with the line. */
export const TRAP_MIN_PREFIX = 4;

/** "4. Nxe5" for White's plies, "5… d6" for Black's (plus any glyph: "4. Nxe5!?"). `i` is the 0-based ply index. */
export function moveLabel(i: number, san: string, glyph?: Glyph): string {
  const no = Math.floor(i / 2) + 1;
  const text = `${san}${glyph ?? ''}`;
  return i % 2 === 0 ? `${no}. ${text}` : `${no}… ${text}`;
}

/** Move number of a 1-based ply count ("move 5" for the 9th ply). */
export function moveNumber(plyCount: number): number {
  return Math.floor((plyCount - 1) / 2) + 1;
}

const bare = (s: string) =>
  s
    .replace(/\s+(Game|Defen[cs]e)$/i, '')
    .trim()
    .toLowerCase();

/**
 * The opening family from its Lichess name: the text before ':' without a trailing
 * " Game" ("Four Knights Game: Halloween Gambit" → "Four Knights"). Null when it
 * only repeats the opening's own name.
 */
export function openingFamily(o: Pick<Opening, 'name' | 'lichessName'>): string | null {
  const head = o.lichessName.split(':')[0].trim().replace(/\s+Game$/, '');
  if (!head || bare(head) === bare(o.name)) return null;
  return head;
}

/** "C47 · Four Knights · Main line" (shown uppercase): ECO, family, then the line. */
export function lineLabel(o: Opening, line: Line): string {
  const family = openingFamily(o);
  const which = line.id === o.main.id ? 'Main line' : line.name;
  return [o.eco, family, which].filter(Boolean).join(' · ');
}

export interface TrapMark {
  /** Cursor value (1-based ply count) of the last ply the trap shares with the line. */
  n: number;
  trap: Trap;
}

/**
 * Traps that grow out of this line: for each trap, the longest common prefix with
 * the line's plies. If it is at least TRAP_MIN_PREFIX long, the last shared ply is
 * where the trap starts.
 */
export function trapMarks(plies: Ply[], traps: Trap[]): TrapMark[] {
  const out: TrapMark[] = [];
  for (const trap of traps) {
    let k = 0;
    while (k < plies.length && k < trap.moves.length && plies[k].san === trap.moves[k].san) k++;
    if (k >= TRAP_MIN_PREFIX) out.push({ n: k, trap });
  }
  return out.sort((a, b) => a.n - b.n);
}

export interface Walk {
  /** FEN after n plies (fens[0] = start). */
  fens: string[];
  /** [from, to] of ply i. */
  moves: [string, string][];
}

export function walk(plies: Ply[]): Walk {
  const g = new Chess();
  const fens = [g.fen()];
  const moves: [string, string][] = [];
  for (const p of plies) {
    const m = g.move(p.san);
    moves.push([m.from, m.to]);
    fens.push(g.fen());
  }
  return { fens, moves };
}

/**
 * The arrows drawn for a ply: its own, or by default the move itself (from-square to
 * to-square) in the cream move tone, so the spotlight's lean always has its reason.
 * A knight's jump bends round the corner of its L (the board draws that curve).
 */
export function arrowsFor(ply: Ply, move: [string, string]): Arrow[] {
  if (ply.arrows?.length) return ply.arrows;
  return [{ from: move[0], to: move[1], tone: 'move' }];
}

export function reducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** The "not found" view shared by Explore and Drill. */
export function missing(note: string, extra?: HTMLElement, opts: { mode?: string; title?: string } = {}): HTMLElement {
  const { root } = placeholder({ mode: opts.mode ?? 'Explore', title: opts.title ?? 'Opening not found', note });
  const text = root.querySelector('.ph__text')!;
  const actions = h('div', { class: 'ph__actions' }, h('a', { class: 'btn btn--secondary', href: '#/' }, 'Back to home'), extra);
  text.append(actions);
  return root;
}

/** The line with this id (no id: the main line). */
export function findLine(o: Opening, id: string | undefined): Line | undefined {
  if (!id || id === o.main.id) return o.main;
  return o.sidelines.find((l) => l.id === id);
}

/** Options of the shared line view. */
export interface LineViewOptions {
  /**
   * 'explore' (default) is the Explore screen. 'home' previews the up-next line on Home:
   * the same stage and panel, but line switches stay in place (no hash), the opening
   * name is an h2 under Home's own h1, and there is no print link.
   */
  variant?: 'explore' | 'home';
  /** Extra nodes at the foot of the line panel (Home: its due line and main action, the settings row). */
  panelFoot?: HTMLElement[];
}

export interface LineView {
  root: HTMLElement;
  destroy(): void;
}

/**
 * Explore: walk through a line move by move. The board shows ply `n` (0 = start)
 * under the spotlight, the move is written in gold with its one-sentence idea below,
 * and the move list (with branch chips and trap markers) lets the player jump around.
 */
export function mount(el: HTMLElement, params: ScreenParams, ctx: AppContext): () => void {
  const o = findOpening(ctx, params.openingId);
  if (!o) {
    const root = missing(`There is no opening called “${params.openingId ?? ''}”.`);
    el.append(root);
    return () => root.remove();
  }
  const first = findLine(o, params.lineId);
  if (!first) {
    const root = missing(
      `The ${o.name} has no line called “${params.lineId}”.`,
      h('a', { class: 'btn btn--primary', href: `#/explore/${o.id}` }, `Open the ${o.name}`),
    );
    el.append(root);
    return () => root.remove();
  }
  const view = createLineView(o, first, ctx);
  el.append(view.root);
  return () => view.destroy();
}

/**
 * The line stage shared by Explore and Home (the comp's three zones on desktop: the
 * framed board with the gold move and its idea under it, and the line panel with the
 * ECO label, the name, the move list, the trap note and Back / Next; one column on a
 * phone). Steps with Next / Back, the arrow keys and a sideways swipe on the board.
 */
export function createLineView(o: Opening, first: Line, ctx: AppContext, opts: LineViewOptions = {}): LineView {
  const home = opts.variant === 'home';
  // ---------- DOM ----------
  const label = h('p', { class: 't-label explore__label' });
  // Unsound gambits: the full honest note opens the line; after that a quiet tag keeps it in view.
  // It is a real button: keyboard and screen-reader users reach the full text through
  // aria-describedby, and a tap or click opens it in a small popover (phones have no hover).
  const tagDesc = o.honesty ? h('span', { class: 'sr-only', id: 'explore-honesty-desc' }, o.honesty) : null;
  const tagPop = o.honesty
    ? h('p', { class: 'explore__tagpop', id: 'explore-honesty-pop', hidden: true }, o.honesty)
    : null;
  const tag = o.honesty
    ? h(
        'button',
        {
          type: 'button',
          class: 'explore__tag',
          'aria-describedby': 'explore-honesty-desc',
          'aria-controls': 'explore-honesty-pop',
          'aria-expanded': 'false',
        },
        'Unsound gambit',
      )
    : null;
  const meta = h('div', { class: 'explore__meta' }, label, tag, tagDesc, tagPop);
  function setTagOpen(open: boolean): void {
    if (!tag || !tagPop) return;
    tagPop.hidden = !open;
    tag.setAttribute('aria-expanded', String(open));
  }
  tag?.addEventListener('click', () => setTagOpen(tagPop!.hidden));
  meta.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !tagPop || tagPop.hidden) return;
    e.preventDefault();
    setTagOpen(false);
    tag!.focus();
  });
  // Phone (Figma 9:1365): the wordmark and the opening pill, which opens the opening sheet.
  // Desktop: the rail lists the openings, so the title is the plain name.
  const brand = h('span', { class: 'wordmark explore__brand', 'aria-hidden': 'true' }, 'Trapdoor');
  const picker = openingPicker(ctx, () => (home ? null : o.id));
  picker.name.textContent = o.name;
  const title = h(
    home ? 'h2' : 'h1',
    { class: 'explore__title', tabindex: home ? undefined : -1 },
    h('span', { class: 'explore__name' }, o.name),
    picker.button,
  );
  const head = h('header', { class: 'explore__head' }, brand, meta, title);

  const honesty = o.honesty
    ? h(
        'p',
        { class: 'explore__honesty' },
        h('strong', { class: 'explore__honesty-lead' }, 'Honest note: '),
        o.honesty,
      )
    : null;

  const boardHost = h('div', { class: 'explore__board' });

  const move = h('p', { class: 'explore__move' });
  const idea = h('p', { class: 'explore__idea' });
  const hint = h('p', { class: 'explore__hint' }, 'Step through with Next, the arrow keys or a swipe across the board.');
  const trapSlot = h('div', { class: 'explore__trap' });
  const plans = h(
    'section',
    { class: 'explore__plans', 'aria-labelledby': 'explore-plans' },
    h(home ? 'h3' : 'h2', { class: 't-label explore__plans-title', id: 'explore-plans' }, 'Plans from here'),
    h('ul', { class: 'explore__plans-list' }, ...o.plans.map((p) => h('li', {}, p))),
  );
  const teach = h('div', { class: 'explore__teach', 'aria-live': 'polite' }, move, idea, hint, trapSlot, plans);

  const list = h('div', { class: 'mlist' });
  const listEmpty = h('p', { class: 'mlist__empty' }, 'Press Next to begin.');
  const listBox = h(
    'section',
    { class: 'explore__moves', 'aria-labelledby': 'explore-moves' },
    h(home ? 'h3' : 'h2', { class: 'sr-only', id: 'explore-moves' }, 'Moves'),
    listEmpty,
    list,
  );
  // The next trap on this line, while it is still ahead of the cursor.
  const ahead = h('div', { class: 'explore__ahead' });

  const back = h('button', { type: 'button', class: 'btn btn--secondary explore__back' }, h('span', { 'aria-hidden': 'true' }, '←'), 'Back');
  const next = h(
    'button',
    { type: 'button', class: 'btn btn--primary explore__next' },
    'Next move',
    h('span', { class: 'btn__arrow', 'aria-hidden': 'true' }, '→'),
  );
  const drill = h(
    'a',
    { class: 'btn btn--primary explore__drill', href: `#/drill/${o.id}` },
    'Drill this line',
    h('span', { class: 'btn__arrow', 'aria-hidden': 'true' }, '→'),
  );
  const nav = h('div', { class: 'explore__nav' }, back, next, drill);
  // The printable A4 sheet (npm run sheets renders public/print/cheatsheets/<id>.pdf).
  const print = home
    ? null
    : h(
        'a',
        {
          class: 'explore__print',
          href: `./print/cheatsheets/${o.id}.pdf`,
          target: '_blank',
          rel: 'noopener',
          title: `A one-page A4 PDF of the ${o.name}: main line, plan and traps`,
        },
        'Print cheat sheet',
        h('span', { class: 'explore__print-arrow', 'aria-hidden': 'true' }, '↗'),
      );

  // The honest note sits in the line panel on desktop (it would push the stage's hint
  // below the fold) and under the idea on a phone.
  const root = h(
    'div',
    { class: `explore${home ? ' explore--home' : ''}`, 'data-opening': o.id },
    h('div', { class: 'explore__stage' }, boardHost, teach),
    h('aside', { class: 'explore__panel', 'aria-label': 'Line' }, head, listBox, ahead, honesty, nav, print, ...(opts.panelFoot ?? [])),
  );

  const board = createSvgBoard(boardHost);
  board.setInteractive(false);
  board.setOrientation(o.side);

  // ---------- state ----------
  let line: Line = first;
  let plies: Ply[] = expandLine(o, line.id);
  let path: Walk = walk(plies);
  let marks: TrapMark[] = [];
  let n = -1;
  let moveButtons: HTMLButtonElement[] = [];

  function chip(text: string, onClick: () => void, opts: { kicker?: string; cls?: string } = {}): HTMLButtonElement {
    const b = h(
      'button',
      { type: 'button', class: `linechip${opts.cls ? ` ${opts.cls}` : ''}` },
      opts.kicker ? h('span', { class: 'linechip__kicker' }, opts.kicker) : null,
      h('span', { class: 'linechip__name' }, text),
    );
    b.addEventListener('click', onClick);
    return b;
  }

  /** Annotations (branch chips, trap links) keyed by the 0-based ply index they follow. */
  function annotations(): Map<number, HTMLElement[]> {
    const at = new Map<number, HTMLElement[]>();
    const add = (ply: number, node: HTMLElement) => {
      const k = Math.max(-1, ply);
      at.set(k, [...(at.get(k) ?? []), node]);
    };
    const onMain = line.id === o!.main.id;
    const limit = onMain ? plies.length : line.branchPly;
    for (const s of o!.sidelines) {
      if (s.id === line.id || s.branchPly > limit) continue;
      add(
        s.branchPly - 1,
        chip(s.name, () => switchLine(s), {
          kicker: s.deviation ? 'If they don’t play along' : s.bestDefence ? 'Best defence' : undefined,
        }),
      );
    }
    if (!onMain) {
      add(line.branchPly - 1, chip('Back to main line', () => switchLine(o!.main), { cls: 'linechip--main' }));
    }
    for (const m of marks) {
      add(
        m.n - 1,
        h(
          'a',
          { class: 'trapmark', href: `#/traps/${o!.id}/${m.trap.id}`, 'data-trap': m.trap.id, 'data-n': m.n },
          h('span', { class: 'trapmark__dot', 'aria-hidden': 'true' }, '!'),
          `Trap: ${m.trap.name}`,
        ),
      );
    }
    return at;
  }

  function buildList(): void {
    const notes = annotations();
    const trapAt = new Set(marks.map((m) => m.n));
    // Each note row carries the cursor value from which it is revealed.
    const row = (nodes: HTMLElement[], from: number) => h('div', { class: 'mnote', 'data-from': from }, ...nodes);
    const out: HTMLElement[] = [];
    moveButtons = [];
    if (notes.has(-1)) out.push(row(notes.get(-1)!, 0));
    for (let i = 0; i < plies.length; i += 2) {
      const cells: HTMLElement[] = [h('span', { class: 'mnum', 'aria-hidden': 'true' }, `${i / 2 + 1}.`)];
      const glyphed = (j: number) => `${plies[j].san}${plies[j].glyph ?? ''}`;
      for (const j of [i, i + 1]) {
        if (j >= plies.length) break;
        const target = j + 1;
        const b = h(
          'button',
          {
            type: 'button',
            class: `mv${j % 2 ? ' mv--black' : ''}${trapAt.has(target) ? ' mv--trap' : ''}`,
            'data-n': target,
            'aria-label': moveLabel(j, plies[j].san, plies[j].glyph) + (trapAt.has(target) ? ' (a trap starts here)' : ''),
          },
          glyphed(j),
        );
        b.addEventListener('click', () => go(target));
        moveButtons.push(b);
        cells.push(b);
      }
      out.push(h('div', { class: 'mrow', 'data-from': i + 1 }, ...cells));
      // Notes after White's ply show once that ply is reached; after Black's, once Black's is.
      if (notes.has(i)) out.push(row(notes.get(i)!, i + 1));
      if (notes.has(i + 1)) out.push(row(notes.get(i + 1)!, i + 2));
    }
    list.replaceChildren(...out);
  }

  function renderHead(): void {
    label.textContent = lineLabel(o!, line);
    root.classList.toggle('explore--sideline', line.id !== o!.main.id);
    root.classList.toggle('explore--traps', marks.length > 0);
  }

  /** "! Trap ahead on move N." with the trap's caption, while the next trap is still ahead. */
  function renderAhead(): void {
    const onTrap = marks.some((x) => x.n === n);
    const next = onTrap ? undefined : marks.find((x) => x.n > n);
    if (!next) {
      ahead.replaceChildren();
      ahead.hidden = true;
      return;
    }
    ahead.hidden = false;
    ahead.replaceChildren(
      h(
        'div',
        { class: 'trapahead', 'data-trap': next.trap.id },
        h('span', { class: 'trapahead__mark', 'aria-hidden': 'true' }, '!'),
        h(
          'p',
          { class: 'trapahead__body' },
          h('strong', { class: 'trapahead__title' }, `Trap ahead on move ${moveNumber(next.n)}.`),
          h('span', { class: 'trapahead__text' }, ` ${next.trap.caption}`),
        ),
      ),
    );
  }

  /** Only the moves played so far are listed (no spoilers); notes appear once their ply is reached. */
  function revealList(): void {
    listEmpty.hidden = n > 0;
    for (const b of moveButtons) b.hidden = Number(b.dataset.n) > n;
    for (const r of list.querySelectorAll<HTMLElement>('.mrow, .mnote')) r.hidden = Number(r.dataset.from) > n || n === 0;
  }

  function renderTrapNote(): void {
    const m = marks.find((x) => x.n === n);
    if (!m) {
      trapSlot.replaceChildren();
      trapSlot.hidden = true;
      return;
    }
    trapSlot.hidden = false;
    trapSlot.replaceChildren(
      h(
        'div',
        { class: 'trapnote', 'data-trap': m.trap.id },
        h('span', { class: 'trapnote__mark', 'aria-hidden': 'true' }, '!'),
        h(
          'p',
          { class: 'trapnote__body' },
          h('strong', { class: 'trapnote__title' }, `Trap: ${m.trap.name}`),
          h('span', { class: 'trapnote__text' }, m.trap.caption),
          ' ',
          h(
            'a',
            { class: 'trapnote__link', href: `#/traps/${o!.id}/${m.trap.id}` },
            'See it in the Gambit Room',
            h('span', { 'aria-hidden': 'true' }, ' →'),
          ),
        ),
      ),
    );
  }

  function reveal(): void {
    const cur = n > 0 ? moveButtons[n - 1] : null;
    const behavior: ScrollBehavior = reducedMotion() ? 'auto' : 'smooth';
    if (typeof list.scrollTo !== 'function') return;
    if (list.scrollWidth > list.clientWidth + 1) {
      const left = cur ? cur.offsetLeft - (list.clientWidth - cur.offsetWidth) / 2 : 0;
      list.scrollTo({ left: Math.max(0, left), behavior });
    } else if (list.scrollHeight > list.clientHeight + 1) {
      if (!cur) return list.scrollTo({ top: 0, behavior });
      const pad = 8;
      if (cur.offsetTop - pad < list.scrollTop) list.scrollTo({ top: cur.offsetTop - pad, behavior });
      else if (cur.offsetTop + cur.offsetHeight + pad > list.scrollTop + list.clientHeight) {
        list.scrollTo({ top: cur.offsetTop + cur.offsetHeight + pad - list.clientHeight, behavior });
      }
    }
  }

  function go(target: number, opts: { animate?: boolean } = {}): void {
    const t = Math.max(0, Math.min(plies.length, target));
    if (t === n && !opts.animate) return;
    const animate = opts.animate ?? t === n + 1;
    n = t;
    root.dataset.n = String(n);

    void board.setPosition(path.fens[n], { lastMove: n > 0 ? path.moves[n - 1] : undefined, animate });
    board.setArrows(n > 0 ? arrowsFor(plies[n - 1], path.moves[n - 1]) : []);
    // At the start the stage is in shadow, with one pool of light on the piece that moves first.
    board.setHighlight(n === 0 && path.moves.length > 0 ? path.moves[0][0] : null, 'focus');

    const atStart = n === 0;
    const atEnd = n === plies.length;
    move.hidden = atStart;
    move.textContent = atStart ? '' : moveLabel(n - 1, plies[n - 1].san, plies[n - 1].glyph);
    idea.textContent = atStart ? o!.summary : plies[n - 1].idea;
    hint.hidden = !atStart;
    plans.hidden = !atEnd;
    if (honesty) honesty.hidden = !atStart;
    if (tag) tag.hidden = atStart;
    setTagOpen(false);
    root.classList.toggle('explore--tagged', !!tag && !atStart);
    renderTrapNote();
    renderAhead();
    revealList();

    back.disabled = atStart;
    next.hidden = atEnd;
    drill.hidden = !atEnd;
    root.classList.toggle('explore--end', atEnd);

    moveButtons.forEach((b, i) => {
      const on = i === n - 1;
      b.classList.toggle('is-current', on);
      if (on) b.setAttribute('aria-current', 'step');
      else b.removeAttribute('aria-current');
    });
    reveal();
  }

  function setLine(l: Line, cursor: number): void {
    line = l;
    // "Drill this line" drills the line on screen (main line included), not whatever pickLine serves.
    drill.setAttribute('href', `#/drill/${o!.id}/${l.id}`);
    plies = expandLine(o!, l.id);
    path = walk(plies);
    marks = trapMarks(plies, o!.traps);
    renderHead();
    buildList();
    n = -1;
    go(cursor, { animate: false });
  }

  function switchLine(l: Line): void {
    if (l.id === line.id) return;
    const from = line;
    const cursor = l.id === o!.main.id ? from.branchPly + 1 : l.branchPly + 1;
    setLine(l, cursor);
    if (home) return; // Home previews the line in place; its route stays #/
    const hash = l.id === o!.main.id ? `#/explore/${o!.id}` : `#/explore/${o!.id}/${l.id}`;
    history.replaceState(history.state, '', hash);
  }

  // ---------- input ----------
  back.addEventListener('click', () => go(n - 1));
  next.addEventListener('click', () => go(n + 1));

  function onKey(e: KeyboardEvent): void {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (!root.isConnected || root.closest('[inert]')) return;
    // A modal sheet (the opening list) is up: its own keys, never the board behind it.
    if (document.querySelector('dialog[open]')) return;
    const t = e.target instanceof HTMLElement ? e.target : null;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    const to: Record<string, number> = { ArrowRight: n + 1, ArrowLeft: n - 1, Home: 0, End: plies.length };
    if (!(e.key in to)) return;
    e.preventDefault();
    go(to[e.key]);
  }
  document.addEventListener('keydown', onKey);

  let swipe: { id: number; x: number; y: number } | null = null;
  const onDown = (e: PointerEvent) => {
    if (e.isPrimary === false || (e.pointerType === 'mouse' && e.button !== 0)) return;
    swipe = { id: e.pointerId, x: e.clientX, y: e.clientY };
  };
  const onUp = (e: PointerEvent) => {
    if (!swipe || e.pointerId !== swipe.id) return;
    const dx = e.clientX - swipe.x;
    const dy = e.clientY - swipe.y;
    swipe = null;
    if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) <= Math.abs(dy)) return;
    go(dx < 0 ? n + 1 : n - 1);
  };
  const onCancel = () => {
    swipe = null;
  };
  boardHost.addEventListener('pointerdown', onDown);
  boardHost.addEventListener('pointerup', onUp);
  boardHost.addEventListener('pointercancel', onCancel);

  // The shell ignores a hash it thinks it is already showing (replaceState does not
  // tell it about line switches), so follow explicit links to this opening here.
  function onHash(): void {
    const r = parseRoute(window.location.hash);
    if (r.name !== 'explore' || r.params.openingId !== o!.id) return;
    const l = findLine(o!, r.params.lineId);
    if (l && l.id !== line.id) setLine(l, 0);
  }
  if (!home) window.addEventListener('hashchange', onHash);

  setLine(line, 0);

  return {
    root,
    destroy() {
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('hashchange', onHash);
      board.destroy();
      root.remove();
    },
  };
}
