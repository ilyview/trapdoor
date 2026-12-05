import { Chess } from 'chess.js';
import type { AppContext, ScreenParams } from '../app/context';
import { squareXY } from '../board/geometry';
import { placement } from '../board/moves';
import { createSvgBoard, pieceUrl } from '../board/svg-board';
import type { BoardView, CameraApi, CameraPreset } from '../board/types';
import { playSequence } from '../board3d/sequence';
import { canUseWebGL, FALLBACK_NOTE, NO_WEBGL_NOTE } from '../board3d/webgl';
import type { Opening, Side, Trap } from '../data/types';
import { beatsFor } from '../traps/beats';
import { h } from '../ui/dom';
import { loadingPill, reveal3d, start3d } from '../ui/lazy3d';
import '../ui/explore.css';
import '../ui/traps.css';
import { missing, moveLabel, openingFamily, reducedMotion, walk, type Walk } from './explore';
import { findOpening } from './placeholder';

/** Camera move when stepping by hand on the 3D board (ms). */
export const STEP_CAMERA_MS = 560;

const sideName = (s: Side) => (s === 'white' ? 'White' : 'Black');

/** The move number a 0-based ply falls on ("move 7" for ply 13). */
export function plyMoveNumber(ply: number): number {
  return Math.floor(ply / 2) + 1;
}

/** "For you" for a trap the player springs, "Against you" for one sprung on the player. */
export function trapTag(t: Trap): string {
  return t.side === 'for' ? 'For you' : 'Against you';
}

/** The panel label: ECO · family · trap ("D09 · Queen's Gambit Declined · Trap 1 of 2"). */
export function trapLabel(o: Opening, t: Trap): string {
  const i = o.traps.indexOf(t);
  const which = o.traps.length > 1 ? `Trap ${i + 1} of ${o.traps.length}` : 'Trap';
  return [o.eco, openingFamily(o), which].filter(Boolean).join(' · ');
}

/** The square of the king in check in this position (the side to move), if any. */
export function checkedKing(fen: string): string | null {
  const g = new Chess(fen);
  if (!g.inCheck()) return null;
  const k = `${g.turn()}K`;
  for (const [sq, code] of placement(g)) if (code === k) return sq;
  return null;
}

/** The trap's moves up to and including the punchline. */
export function trapPlies(t: Trap) {
  return t.moves.slice(0, t.punchlinePly + 1);
}

/** The blunder that lets the trap spring: the last ply up to the punchline marked ?? or ?. */
export function trapMistake(t: Trap): number | null {
  for (let i = Math.min(t.punchlinePly, t.moves.length - 1); i >= 0; i--) {
    const g = t.moves[i].glyph;
    if (g === '??' || g === '?') return i;
  }
  return null;
}

/**
 * The Gambit Room. `#/traps` and `#/traps/:openingId`: the gallery, every trap grouped
 * by opening (the opening's group marked and scrolled into view). `#/traps/:openingId/:trapId`:
 * the theatre, where the trap plays on a 3D stage (WebGL and motion allowed) or steps
 * through on the 2D board, and the stage goes dark when it springs.
 */
export function mount(el: HTMLElement, params: ScreenParams, ctx: AppContext): () => void {
  const fail = (root: HTMLElement) => {
    el.append(root);
    return () => root.remove();
  };
  if (!params.openingId) return mountGallery(el, ctx, null);
  const o = findOpening(ctx, params.openingId);
  if (!o) {
    return fail(
      missing(
        `There is no opening called “${params.openingId}”.`,
        h('a', { class: 'btn btn--primary', href: '#/traps' }, 'See all traps'),
        { mode: 'Gambit Room' },
      ),
    );
  }
  if (!params.trapId) return mountGallery(el, ctx, o);
  const trap = o.traps.find((t) => t.id === params.trapId);
  if (!trap) {
    return fail(
      missing(
        `The ${o.name} has no trap called “${params.trapId}”.`,
        h('a', { class: 'btn btn--primary', href: `#/traps/${o.id}` }, 'Back to gallery'),
        { mode: 'Gambit Room', title: 'Trap not found' },
      ),
    );
  }
  return mountTheatre(el, o, trap);
}

// ====================================================================== gallery

const SVG_NS = 'http://www.w3.org/2000/svg';
let thumbCount = 0;

function svgEl<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}): SVGElementTagNameMap[K] {
  const n = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  return n;
}

/**
 * A still of the punchline position: one static SVG (squares, the shipped piece
 * pictures, a dim with a hole of light on the square that springs the trap). No board
 * object, no listeners: cheap enough for a card each.
 */
export function trapThumb(o: Opening, t: Trap): SVGSVGElement {
  const id = `tthumb-${++thumbCount}`;
  const path = walk(trapPlies(t));
  const p = t.punchlinePly;
  const fen = path.fens[p + 1];
  const [from, to] = path.moves[p];
  const side = o.side;
  const svg = svgEl('svg', { class: 'tthumb', viewBox: '0 0 8 8', 'aria-hidden': 'true', focusable: 'false' });
  svg.dataset.fen = fen;
  const at = (sq: string) => squareXY(sq, side);
  const tc = at(to);

  const defs = svgEl('defs');
  const grad = svgEl('radialGradient', { id: `${id}-g` });
  for (const [offset, op] of [[0, 1], [0.4, 1], [1, 0]]) grad.append(svgEl('stop', { offset, 'stop-color': 'black', 'stop-opacity': op }));
  const mask = svgEl('mask', { id: `${id}-m`, maskUnits: 'userSpaceOnUse', x: 0, y: 0, width: 8, height: 8 });
  mask.append(
    svgEl('rect', { width: 8, height: 8, fill: 'white' }),
    svgEl('circle', { cx: tc.x + 0.5, cy: tc.y + 0.5, r: 2.6, fill: `url(#${id}-g)` }),
  );
  defs.append(grad, mask);
  svg.append(defs, svgEl('rect', { width: 8, height: 8, class: 'tthumb__dark' }));
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) if ((r + c) % 2 === 0) svg.append(svgEl('rect', { x: c, y: r, width: 1, height: 1, class: 'tthumb__light' }));
  }
  const fc = at(from);
  svg.append(
    svgEl('rect', { x: fc.x, y: fc.y, width: 1, height: 1, class: 'tthumb__from' }),
    svgEl('rect', { x: tc.x, y: tc.y, width: 1, height: 1, class: 'tthumb__to' }),
  );
  for (const [sq, code] of placement(new Chess(fen))) {
    const q = at(sq);
    const img = svgEl('image', { x: q.x + 0.04, y: q.y + 0.04, width: 0.92, height: 0.92 });
    img.setAttribute('href', pieceUrl(code));
    svg.append(img);
  }
  svg.append(
    svgEl('rect', { width: 8, height: 8, class: 'tthumb__dim', mask: `url(#${id}-m)` }),
    svgEl('rect', { x: tc.x + 0.05, y: tc.y + 0.05, width: 0.9, height: 0.9, rx: 0.08, class: 'tthumb__ring' }),
  );
  return svg;
}

/** One row of the index: the trap's name, For / Against and the move, its full caption, a small still. */
function trapCard(o: Opening, t: Trap): HTMLElement {
  const p = t.punchlinePly;
  return h(
    'a',
    { class: `tcard tcard--${t.side}`, href: `#/traps/${o.id}/${t.id}`, 'data-trap': t.id, 'data-opening': o.id },
    h(
      'span',
      { class: 'tcard__body' },
      h(
        'span',
        { class: 'tcard__line' },
        h('span', { class: 'tcard__name' }, t.name),
        h('span', { class: `tcard__tag tcard__tag--${t.side}` }, trapTag(t)),
        h('span', { class: 'tcard__when' }, `Move ${plyMoveNumber(p)}`),
      ),
      h('span', { class: 'tcard__opening' }, o.name),
      h('span', { class: 'tcard__teaser' }, t.caption),
    ),
    h('span', { class: 'tcard__thumb' }, trapThumb(o, t)),
  );
}

function mountGallery(el: HTMLElement, ctx: AppContext, current: Opening | null): () => void {
  const withTraps = ctx.openings.filter((o) => o.traps.length > 0);
  const count = withTraps.reduce((n, o) => n + o.traps.length, 0);
  const groups = withTraps.map((o) =>
    h(
      'section',
      {
        class: `tgroup${o === current ? ' is-current' : ''}`,
        id: `traps-${o.id}`,
        'data-opening': o.id,
        'aria-labelledby': `traps-${o.id}-name`,
      },
      h(
        'h2',
        { class: 'tgroup__head', id: `traps-${o.id}-name` },
        h('span', { class: 'tgroup__name' }, o.name),
        h('span', { class: 'tgroup__meta' }, `${o.eco} · ${sideName(o.side)}`),
      ),
      h('ul', { class: 'tgroup__list', role: 'list' }, ...o.traps.map((t) => h('li', {}, trapCard(o, t)))),
    ),
  );
  const root = h(
    'div',
    { class: 'tgal', 'data-opening': current?.id, 'data-count': count },
    h(
      'header',
      { class: 'tgal__head' },
      h('span', { class: 'wordmark tgal__brand', 'aria-hidden': 'true' }, 'Trapdoor'),
      h('h1', { class: 'tgal__title', tabindex: -1 }, 'The Gambit Room'),
      h(
        'p',
        { class: 'tgal__lede' },
        `${count} traps from your openings. Open one, and watch it spring on a dark stage.`,
      ),
    ),
    h('div', { class: 'tgal__groups' }, ...groups),
  );
  el.append(root);

  // The shell scrolls to the top after mounting: bring the chosen opening into view after that.
  let raf = 0;
  if (current) {
    const g = root.querySelector<HTMLElement>(`#traps-${current.id}`);
    raf = requestAnimationFrame(() => {
      raf = 0;
      if (g && typeof g.scrollIntoView === 'function' && g !== groups[0]) {
        g.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' });
      }
    });
  }
  return () => {
    if (raf) cancelAnimationFrame(raf);
    root.remove();
  };
}

// ====================================================================== theatre

type StageBoard = BoardView & { camera: CameraApi; setAccent?(tone: 'gold' | 'trap'): void };

const stillCamera: CameraApi = { goTo: () => Promise.resolve() };

function mountTheatre(el: HTMLElement, o: Opening, trap: Trap): () => void {
  const plies = trapPlies(trap);
  const P = plies.length - 1;
  const END = P + 1;
  const path: Walk = walk(plies);
  const punchSq = path.moves[P][1];
  const kingSq = checkedKing(path.fens[END]);
  const mistake = trapMistake(trap);
  const against = trap.side === 'against';
  const still = reducedMotion();
  const webgl = canUseWebGL();
  const want3d = webgl && !still;

  // ---------- DOM ----------
  const brand = h('span', { class: 'wordmark traps__brand', 'aria-hidden': 'true' }, 'Trapdoor');
  const galleryLink = h(
    'a',
    { class: 'traps__gallery', href: `#/traps/${o.id}` },
    h('span', { class: 'traps__gallery-arrow', 'aria-hidden': 'true' }, '←'),
    'Back to gallery',
  );
  const label = h('p', { class: 't-label explore__label traps__label' }, trapLabel(o, trap));
  const title = h('h1', { class: 'traps__title', tabindex: -1 }, trap.name);
  const sub = h(
    'p',
    { class: 'traps__sub' },
    h('span', { class: `tcard__tag tcard__tag--${trap.side} traps__tag` }, trapTag(trap)),
    h('span', { class: 'traps__sub-text' }, `${o.name}. You play ${sideName(o.side)}.`),
  );
  const head = h('header', { class: 'traps__head' }, brand, galleryLink, label, title, sub);

  const boardHost = h('div', { class: 'traps__board' });
  const boardLoading = loadingPill('traps__board-loading');

  const moveLine = h('p', { class: 'traps__move' });
  const text = h('p', { class: 'traps__text' });
  const teach = h('div', { class: 'traps__teach', 'aria-live': 'polite' }, moveLine, text);

  const noteTitle = h('strong', { class: 'trapnote__title traps__note-title' });
  const noteText = h('span', { class: 'trapnote__text traps__caption' }, trap.caption);
  const note = h(
    'div',
    { class: 'trapnote traps__note', 'data-trap': trap.id },
    h('span', { class: 'trapnote__mark', 'aria-hidden': 'true' }, '!'),
    h('p', { class: 'trapnote__body' }, noteTitle, noteText),
  );

  const list = h('div', { class: 'mlist traps__list' });
  const listEmpty = h('p', { class: 'mlist__empty' }, 'The moves appear here as they are played.');
  const listBox = h(
    'section',
    { class: 'explore__moves traps__moves', 'aria-labelledby': 'traps-moves' },
    h('h2', { class: 'sr-only', id: 'traps-moves' }, 'Moves'),
    listEmpty,
    list,
  );

  const viewNote = h('p', { class: 'traps__view-note', hidden: true });

  const arrow = () => h('span', { class: 'btn__arrow', 'aria-hidden': 'true' }, '→');
  const back = h('button', { type: 'button', class: 'btn btn--secondary traps__back' }, h('span', { 'aria-hidden': 'true' }, '←'), 'Back');
  const next = h('button', { type: 'button', class: 'btn btn--primary traps__next' }, 'Next', arrow());
  const replayLabel = h('span', {});
  const replay = h('button', { type: 'button', class: 'btn btn--secondary traps__replay' }, replayLabel);
  // A trap set against you is never drilled (that would rehearse the blunder): drill the main line instead
  // (by its id: plain #/drill/<opening> picks whatever is due, which may be a sideline).
  const drill = h(
    'a',
    { class: 'btn btn--secondary traps__drill', href: against ? `#/drill/${o.id}/${o.main.id}` : `#/drill/${o.id}/trap-${trap.id}` },
    against ? 'Drill the main line' : 'Drill this trap',
    arrow(),
  );
  const nav = h('div', { class: 'traps__nav' }, back, next);
  const more = h('div', { class: 'traps__more' }, replay, drill);

  const root = h(
    'div',
    { class: `traps traps--theatre traps--${trap.side}`, 'data-opening': o.id, 'data-trap': trap.id },
    h('div', { class: 'traps__stage' }, boardHost, teach),
    h('aside', { class: 'traps__panel', 'aria-label': 'Trap' }, head, listBox, note, nav, more, viewNote),
  );
  el.append(root);

  // ---------- moves list (Explore's look: revealed as played, the current one gold) ----------
  const moveButtons: HTMLButtonElement[] = [];
  const rows: HTMLElement[] = [];
  for (let i = 0; i < plies.length; i += 2) {
    const cells: HTMLElement[] = [h('span', { class: 'mnum', 'aria-hidden': 'true' }, `${i / 2 + 1}.`)];
    for (const j of [i, i + 1]) {
      if (j >= plies.length) break;
      const p = plies[j];
      const b = h(
        'button',
        {
          type: 'button',
          class: `mv${j % 2 ? ' mv--black' : ''}${j === P ? ' mv--punch' : ''}${j === mistake ? ' mv--mistake' : ''}`,
          'data-n': j + 1,
          'aria-label': moveLabel(j, p.san, p.glyph) + (j === P ? ' (the punchline)' : ''),
        },
        `${p.san}${p.glyph ?? ''}`,
      );
      b.addEventListener('click', () => step(j + 1));
      moveButtons.push(b);
      cells.push(b);
    }
    rows.push(h('div', { class: 'mrow', 'data-from': i + 1 }, ...cells));
  }
  list.replaceChildren(...rows);

  // ---------- board ----------
  const make2d = (): StageBoard => Object.assign(createSvgBoard(boardHost), { camera: stillCamera });
  let board: StageBoard = make2d();
  let kind: '2d' | '3d' = '2d';
  board.setInteractive(false);
  board.setOrientation(o.side);
  boardHost.append(boardLoading);

  // ---------- state ----------
  /** Plies on the board (0 = start, END = the punchline played). */
  let n = 0;
  let dark = false;
  let playing = false;
  /** Bumped by anything that takes over the board (a step, a replay, unmount). */
  let gen = 0;
  let run: AbortController | null = null;
  let unmounted = false;
  /** Ends the 2D→3D crossfade at once (unmount mid-fade). */
  let finishReveal: (() => void) | null = null;

  /**
   * Lights out (or back up). The punchline's words wait for this: the piece lands, the
   * stage goes dark, then the move and the caption are revealed.
   */
  function setDark(on: boolean): void {
    const was = dark;
    dark = on;
    root.classList.toggle('traps--dark', on);
    board.setAccent?.(on ? 'trap' : 'gold');
    board.setHighlight(on ? punchSq : null, 'hint');
    // The checked king keeps its own pool of light beside the punchline square (2D).
    if (on && kingSq) board.setHighlight(kingSq, 'focus');
    if (on === was) return;
    renderTeach();
    renderNote();
    if (on && n === END) revealNote();
  }

  /** On a phone the caption may sit below the fold: bring it up clear of the sticky buttons. */
  function revealNote(): void {
    if (typeof note.scrollIntoView !== 'function' || typeof window.matchMedia !== 'function') return;
    if (!window.matchMedia('(max-width: 1023.98px)').matches) return;
    note.scrollIntoView({ block: 'nearest', behavior: still ? 'auto' : 'smooth' });
  }

  /** Which camera shot the 3D stage is on (close shots soften the canvas edges). */
  function setShot(shot: CameraPreset): void {
    root.classList.toggle('traps--close', kind === '3d' && shot !== 'overview');
  }

  function setViewNote(t: string): void {
    viewNote.textContent = t;
    viewNote.hidden = !t;
  }

  // ---------- rendering ----------
  function renderTeach(): void {
    // No kicker above the move (the comp has none): what it said lives in the sentence,
    // and at the punchline in the red note's heading.
    // Until the stage is dark the punchline's move stays unsaid: the previous ply holds the stage.
    const n = shownPly();
    if (n === 0) {
      moveLine.textContent = trap.name;
      moveLine.dataset.tone = 'plain';
      const when = `move ${plyMoveNumber(P)}`;
      const you = `you play ${sideName(o.side)}`;
      text.textContent = against
        ? `A trap set against you in the ${o.name}: ${you}, and it springs on ${when}. Watch for it.`
        : `Your trap in the ${o.name}: ${you}, and it springs on ${when}.`;
      return;
    }
    const i = n - 1;
    const p = plies[i];
    moveLine.textContent = moveLabel(i, p.san, p.glyph);
    moveLine.dataset.tone = 'gold';
    text.textContent = i === mistake && n !== END ? `${against ? 'The mistake to avoid' : 'The mistake'}: ${p.idea}` : p.idea;
  }

  /** The ply count the words under the board describe (the punchline only once it is dark). */
  function shownPly(): number {
    return n === END && !dark ? END - 1 : n;
  }

  function renderNote(): void {
    note.hidden = !(n === END && dark);
    if (mistake === null) {
      noteTitle.textContent = against ? 'Watch out for this' : 'The trap';
      return;
    }
    const who = (mistake % 2 === 0 ? 'white' : 'black') as Side;
    const m = plies[mistake];
    // A trap against you is a warning: the heading says so (it was the kicker's job).
    const lead = `${against ? 'Watch out. ' : ''}${who === o.side ? 'Where you go wrong' : `Where ${sideName(who)} went wrong`}`;
    noteTitle.textContent = `${lead}: ${moveLabel(mistake, m.san, m.glyph)}`;
  }

  function renderList(): void {
    listEmpty.hidden = n > 0;
    for (const b of moveButtons) b.hidden = Number(b.dataset.n) > n;
    for (const r of rows) r.hidden = Number(r.dataset.from) > n;
    moveButtons.forEach((b, i) => {
      const on = i === n - 1;
      b.classList.toggle('is-current', on);
      if (on) b.setAttribute('aria-current', 'step');
      else b.removeAttribute('aria-current');
    });
    const cur = n > 0 ? moveButtons[n - 1] : null;
    if (!cur || typeof list.scrollTo !== 'function') return;
    const behavior: ScrollBehavior = still || playing ? 'auto' : 'smooth';
    if (list.scrollWidth > list.clientWidth + 1) {
      list.scrollTo({ left: Math.max(0, cur.offsetLeft - (list.clientWidth - cur.offsetWidth) / 2), behavior });
    } else if (list.scrollHeight > list.clientHeight + 1) {
      const pad = 8;
      if (cur.offsetTop + cur.offsetHeight + pad > list.scrollTop + list.clientHeight) {
        list.scrollTo({ top: cur.offsetTop + cur.offsetHeight + pad - list.clientHeight, behavior });
      }
    }
  }

  function renderNav(): void {
    back.disabled = n === 0;
    next.disabled = n === END;
    const atEnd = n === END && !playing;
    drill.classList.toggle('btn--primary', atEnd);
    drill.classList.toggle('btn--secondary', !atEnd);
    if (kind === '3d') replayLabel.textContent = 'Replay';
    else if (still) replayLabel.textContent = 'Start over';
    else replayLabel.textContent = n === 0 && !playing ? 'Play' : 'Replay';
    replay.disabled = kind === '2d' && still && n === 0;
  }

  function render(): void {
    root.dataset.n = String(n);
    root.dataset.mode = kind;
    root.dataset.state = playing ? 'playing' : n === END ? 'done' : 'idle';
    root.classList.toggle('traps--playing', playing);
    teach.setAttribute('aria-busy', String(playing));
    renderTeach();
    renderNote();
    renderList();
    renderNav();
  }

  // ---------- playing and stepping ----------
  function stop(): void {
    gen++;
    run?.abort();
    run = null;
    playing = false;
  }

  /** Play the trap from the start: the beats on whichever board is up. */
  async function play(): Promise<void> {
    stop();
    const my = gen;
    const ac = new AbortController();
    run = ac;
    playing = true;
    setDark(false);
    board.setArrows([]);
    n = 0;
    render();
    const punchFen = path.fens[END];
    const target = board;
    // The stage goes dark once the punchline's move has landed (the hero camera is still diving).
    const view: StageBoard = {
      camera: target.camera,
      setPosition(fen, opts) {
        const done = target.setPosition(fen, opts);
        if (fen === punchFen) void done.then(() => my === gen && board === target && setDark(true));
        return done;
      },
      setArrows: (a) => target.setArrows(a),
      setHighlight: (sq, tone) => target.setHighlight(sq, tone),
      setOrientation: (side) => target.setOrientation(side),
      setInteractive: (on) => target.setInteractive(on),
      onMove: (cb) => target.onMove(cb),
      destroy: () => target.destroy(),
    };
    await playSequence(view, beatsFor(trap), path, {
      reducedMotion: false,
      signal: ac.signal,
      onBeat: (beat) => {
        if (my !== gen) return;
        if (beat.camera) setShot(beat.camera);
        n = Math.max(0, Math.min(END, beat.ply + 1));
        render();
      },
    });
    if (my !== gen) return;
    run = null;
    playing = false;
    if (n === END && !dark) setDark(true);
    render();
  }

  /** Show ply count `t` by hand (Back / Next, the list, the arrow keys). */
  function step(t: number, force = false): void {
    const target = Math.max(0, Math.min(END, t));
    if (target === n && !playing && !force) return;
    const forward = target === n + 1;
    stop();
    const my = gen;
    n = target;
    const lastMove = n > 0 ? path.moves[n - 1] : undefined;
    if (dark && n !== END) setDark(false);
    const landed = board.setPosition(path.fens[n], { lastMove, animate: forward && !still });
    board.setArrows(n > 0 && n < END ? plies[n - 1].arrows ?? [] : []);
    if (kind === '3d') {
      const shot: CameraPreset = n === 0 ? 'overview' : n === END ? 'punchline' : 'follow';
      setShot(shot);
      void board.camera.goTo(shot, shot === 'punchline' ? STEP_CAMERA_MS * 1.4 : STEP_CAMERA_MS);
    }
    if (n === END) {
      if (still) setDark(true);
      else void landed.then(() => my === gen && n === END && setDark(true));
    }
    render();
  }

  // ---------- 3D: loaded on demand, the 2D board stands in meanwhile ----------
  async function go3d(): Promise<void> {
    boardLoading.hidden = false;
    const { slot, ready } = start3d(boardHost, 'traps__board3d');
    try {
      const b = (await ready) as StageBoard;
      if (unmounted) {
        b.destroy();
        return;
      }
      b.setOrientation(o.side);
      b.setInteractive(false);
      await b.setPosition(path.fens[n], { lastMove: n > 0 ? path.moves[n - 1] : undefined });
      if (unmounted) {
        b.destroy();
        return;
      }
      const old = board;
      board = b;
      kind = '3d';
      // The 3D canvas fades in over the 2D board, which leaves once it is covered.
      finishReveal = reveal3d(slot, 'traps__board3d', () => old.destroy());
      boardLoading.hidden = true;
      // The visitor may have stepped meanwhile: only an untouched stage plays by itself.
      if (n === 0) void play();
      else step(n, true);
    } catch (err) {
      if (unmounted) return;
      // 2D for this visit only (settings stay as they are), with the one-line note.
      console.warn('3D board: falling back to 2D.', err);
      boardLoading.hidden = true;
      setViewNote(FALLBACK_NOTE);
      render();
    }
  }

  // ---------- input ----------
  back.addEventListener('click', () => step(n - 1));
  next.addEventListener('click', () => step(n + 1));
  replay.addEventListener('click', () => {
    if (kind === '2d' && still) step(0);
    else void play();
  });

  function onKey(e: KeyboardEvent): void {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (!root.isConnected || root.closest('[inert]')) return;
    // A modal sheet (the opening list) is up: its own keys, never the board behind it.
    if (document.querySelector('dialog[open]')) return;
    const t = e.target instanceof HTMLElement ? e.target : null;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    const to: Record<string, number> = { ArrowRight: n + 1, ArrowLeft: n - 1, Home: 0, End: END };
    if (!(e.key in to)) return;
    e.preventDefault();
    step(to[e.key]);
  }
  document.addEventListener('keydown', onKey);

  // ---------- start ----------
  void board.setPosition(path.fens[0]);
  if (!webgl) setViewNote(NO_WEBGL_NOTE);
  render();
  if (want3d) void go3d();

  return () => {
    stop();
    unmounted = true;
    document.removeEventListener('keydown', onKey);
    finishReveal?.();
    board.destroy();
    root.remove();
  };
}
