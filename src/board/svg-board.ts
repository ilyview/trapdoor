import { Chess, type Move } from 'chess.js';
import type { Arrow, Side } from '../data/types';
import { FILES, pointToUnits, squareAt, squareAtCell, squareXY } from './geometry';
import { describePiece, isOwn as ownAt, legalFrom as movesFrom, placement, resolveTarget as targetFor } from './moves';
import { openPromotion, type PromotionChooser } from './promotion';
import type { BoardView, HighlightTone, Uci } from './types';
import './svg-board.css';

const NS = 'http://www.w3.org/2000/svg';
const FALLBACK_PIECE_MS = 280;
const DRAG_THRESHOLD_PX = 4;
const FLASH_MS: Record<'error' | 'ok', number> = { error: 400, ok: 560 };
/**
 * Spotlight, in squares (the comp: a 30% warm wash on the move's squares and an
 * elliptical pool of light, everything outside it at the vignette's 55%).
 * Last move: one ellipse, `pool` wide across the move and stretched along it by
 * `stretch` × its length, centred `bias` of the way from the start to the end square
 * (a knight's pool leans `lean` of the way towards the corner its arrow curves round).
 * Drill hint ("lights out"): a round beam of `pool` with a warm `glow` under it.
 * Focus: a round pool on one square with the move's warm wash (Explore's start, before
 * any move: the first move's piece); beside a hint, a smaller second beam (`second`).
 */
const SPOT = {
  lastMove: { pool: 2.2, stretch: 0.27, bias: 0.6, lean: 0.45 },
  hint: { pool: 1.75, glow: 1.2 },
  focus: { pool: 2.2, second: 1.45, glow: 0.95 },
};
/** Arrow geometry in board units (the comp: a 9 px stroke and a 4× marker on a 67.5 px square). */
const ARROW = { headLen: 0.53, headHalf: 0.27, tipInset: 0, startInset: 0 };

const PLAN_DASH = 0.2;
const PLAN_GAP = 0.18;

let instanceCount = 0;

export function pieceUrl(code: string): string {
  return `${import.meta.env.BASE_URL}pieces/${code}.svg`;
}

const PIECE_CODES = ['wK', 'wQ', 'wR', 'wB', 'wN', 'wP', 'bK', 'bQ', 'bR', 'bB', 'bN', 'bP'];
/** Held so the decoded images stay in the cache for the page's life. */
let preloaded: HTMLImageElement[] | null = null;

/** Fetch and decode the twelve piece images once, so a new piece node never waits for one. */
function preloadPieces(): void {
  if (preloaded || typeof Image !== 'function') return;
  preloaded = PIECE_CODES.map((code) => {
    const img = new Image();
    img.decoding = 'async';
    img.src = pieceUrl(code);
    img.decode?.().catch(() => {});
    return img;
  });
}

function el<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number> = {},
  className?: string,
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  if (className) node.setAttribute('class', className);
  return node;
}

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function translate(x: number, y: number, scale = 1): string {
  return scale === 1 ? `translate(${x}px, ${y}px)` : `translate(${x}px, ${y}px) scale(${scale})`;
}

interface DragState {
  from: string;
  pointerId: number;
  x0: number;
  y0: number;
  active: boolean;
  wasSelected: boolean;
  piece: SVGGElement | null;
  hover: string | null;
}

/**
 * The 2D board. One SVG (viewBox 8×8) inside a lit frame; pieces are the shipped
 * Cardinal SVGs. The board never applies a move itself: it emits a legal move,
 * shows it optimistically and ignores further input until the caller answers
 * with setPosition().
 */
export function createSvgBoard(host: HTMLElement): BoardView {
  const uid = `tb-${++instanceCount}`;
  preloadPieces();

  // ---------- DOM ----------
  const root = document.createElement('div');
  root.className = 'tb-board';
  const frame = document.createElement('div');
  frame.className = 'tb-frame';
  const squaresBox = document.createElement('div');
  squaresBox.className = 'tb-squares';
  const grid = document.createElement('div');
  grid.className = 'tb-grid';
  grid.id = uid;
  grid.tabIndex = 0;
  grid.setAttribute('role', 'grid');
  grid.setAttribute('aria-label', 'Chess board');
  const live = document.createElement('div');
  live.className = 'tb-live';
  live.setAttribute('aria-live', 'polite');
  live.setAttribute('aria-atomic', 'true');

  const svg = el('svg', { viewBox: '0 0 8 8', role: 'none', focusable: 'false' }, 'tb-svg');
  grid.append(svg);
  squaresBox.append(grid);
  frame.append(squaresBox);
  root.append(frame, live);
  host.append(root);

  const id = (s: string) => `${uid}-${s}`;
  const url = (s: string) => `url(#${id(s)})`;

  // defs: clip, spotlight gradients, the dim mask, filters
  const defs = el('defs');
  const clip = el('clipPath', { id: id('clip') });
  clip.append(el('rect', { width: 8, height: 8, rx: 0.06 }));
  const glowGrad = el('radialGradient', { id: id('glow') });
  for (const [offset, opacity] of [[0, 1], [0.45, 0.6], [1, 0]]) {
    glowGrad.append(el('stop', { offset, 'stop-opacity': opacity }, 'tb-glow-stop'));
  }
  const holeGrad = el('radialGradient', { id: id('hole') });
  for (const [offset, opacity] of [[0, 1], [0.45, 1], [1, 0]]) {
    holeGrad.append(el('stop', { offset, 'stop-color': 'black', 'stop-opacity': opacity }));
  }
  const mask = el('mask', { id: id('mask'), maskUnits: 'userSpaceOnUse', x: -2, y: -2, width: 12, height: 12 });
  mask.append(el('rect', { x: -2, y: -2, width: 12, height: 12, fill: 'white' }));
  const holes = [0, 1].map(() => el('circle', { r: 1, fill: url('hole') }, 'tb-light'));
  mask.append(...holes);

  // The pieces sit on the board: a soft drop shadow per piece. It is filtered per
  // piece (not on the whole layer) so a move only re-filters what changed, and a
  // piece in motion drops it altogether (.tb-piece--moving).
  const pieceShadow = el('filter', { id: id('piece-shadow'), x: '-20%', y: '-20%', width: '140%', height: '150%' });
  pieceShadow.append(el('feDropShadow', { dx: 0, dy: 0.044, stdDeviation: 0.03 }, 'tb-piece-shadow'));

  const lift = el('filter', { id: id('lift'), x: '-30%', y: '-30%', width: '160%', height: '170%' });
  lift.append(el('feDropShadow', { dx: 0, dy: 0.14, stdDeviation: 0.07 }, 'tb-lift-shadow'));


  defs.append(clip, glowGrad, holeGrad, mask, pieceShadow, lift);

  const layer = (cls: string, attrs: Record<string, string> = {}) => {
    const g = el('g', attrs, cls);
    svg.append(g);
    return g;
  };
  svg.append(defs);
  const cellsLayer = layer('tb-cells', { 'clip-path': url('clip') });
  // One dark base with only the light squares on top: no anti-aliasing seams between squares.
  const boardBase = el('rect', { width: 8, height: 8 }, 'tb-base');
  const coordsLayer = layer('tb-coords', { 'aria-hidden': 'true' });
  const glowLayer = layer('tb-glows', { 'clip-path': url('clip') });
  // The squares of the move itself take a warm wash; the glow pools around them.
  const tints = [0, 1].map(() => el('rect', { width: 1, height: 1 }, 'tb-light tb-tint'));
  const glows = [0, 1].map(() => el('circle', { r: 1, fill: url('glow') }, 'tb-light tb-glow'));
  glowLayer.append(...tints, ...glows);
  const underLayer = layer('tb-under');
  const piecesLayer = layer('tb-pieces');
  const dim = el('rect', { width: 8, height: 8, mask: url('mask'), 'clip-path': url('clip') }, 'tb-dim');
  svg.append(dim);
  const targetsLayer = layer('tb-targets');
  const ringLayer = layer('tb-rings');
  const ring = el('g', {}, 'tb-ring');
  ring.append(
    el('rect', { x: 0.02, y: 0.02, width: 0.96, height: 0.96, rx: 0.08 }, 'tb-ring__glow'),
    el('rect', { x: 0.04, y: 0.04, width: 0.92, height: 0.92, rx: 0.07 }, 'tb-ring__line'),
  );
  ringLayer.append(ring);
  const arrowsLayer = layer('tb-arrows');
  const cursorRect = el('rect', { x: 0.035, y: 0.035, width: 0.93, height: 0.93, rx: 0.06 }, 'tb-cursor');
  svg.append(cursorRect);
  const dragLayer = layer('tb-drag');

  // ---------- state ----------
  let orientation: Side = 'white';
  let chess: Chess | null = null;
  let display = new Map<string, string>();
  const pieceEls = new Map<string, SVGGElement>();
  let interactive = false;
  let pending = false;
  let selected: string | null = null;
  let cursor = 'e2';
  let cursorTouched = false;
  let lastMove: [string, string] | null = null;
  let hint: string | null = null;
  let focus: string | null = null;
  let arrows: Arrow[] = [];
  let drag: DragState | null = null;
  let promo: PromotionChooser | null = null;
  let silentClose = false;
  let animTimer: number | undefined;
  const timers = new Set<number>();
  const waiters = new Set<() => void>();
  const listeners: ((m: Uci) => void)[] = [];
  let destroyed = false;

  const later = (fn: () => void, ms: number) => {
    const t = window.setTimeout(() => {
      timers.delete(t);
      fn();
    }, ms);
    timers.add(t);
    return t;
  };

  const pieceMs = () => {
    const raw = getComputedStyle(root).getPropertyValue('--motion-piece-duration').trim();
    const n = parseFloat(raw);
    if (!raw || Number.isNaN(n)) return FALLBACK_PIECE_MS;
    return raw.endsWith('ms') ? n : n * 1000;
  };

  const reflow = () => void root.getBoundingClientRect();

  const announce = (text: string) => {
    live.textContent = text;
  };

  // ---------- squares, coordinates, cursor ----------
  function renderCells() {
    cellsLayer.replaceChildren(boardBase);
    coordsLayer.replaceChildren();
    for (let row = 0; row < 8; row++) {
      const r = el('g', { role: 'row' });
      for (let col = 0; col < 8; col++) {
        const sq = squareAtCell(col, row, orientation);
        const light = (FILES.indexOf(sq[0]) + Number(sq[1]) - 1) % 2 === 1;
        const cell = el(
          'rect',
          { id: id(sq), role: 'gridcell', x: col, y: row, width: 1, height: 1, 'data-square': sq },
          `tb-sq ${light ? 'tb-sq--light' : 'tb-sq--dark'}`,
        );
        r.append(cell);
        const tone = light ? 'tb-coord tb-coord--on-light' : 'tb-coord tb-coord--on-dark';
        if (col === 0) {
          const t = el('text', { x: col + 0.074, y: row + 0.2, 'font-size': 0.163 }, tone);
          t.textContent = sq[1];
          coordsLayer.append(t);
        }
        if (row === 7) {
          const t = el('text', { x: col + 0.926, y: row + 0.94, 'font-size': 0.163, 'text-anchor': 'end' }, tone);
          t.textContent = sq[0];
          coordsLayer.append(t);
        }
      }
      cellsLayer.append(r);
    }
    updateLabels();
  }

  function updateLabels() {
    for (const cell of cellsLayer.querySelectorAll<SVGRectElement>('[role="gridcell"]')) {
      const sq = cell.getAttribute('data-square')!;
      const code = display.get(sq);
      cell.setAttribute('aria-label', `${sq}, ${code ? describePiece(code) : 'empty'}`);
      cell.setAttribute('aria-selected', String(sq === selected));
    }
  }

  function renderCursor() {
    const { x, y } = squareXY(cursor, orientation);
    cursorRect.style.transform = translate(x, y);
    grid.setAttribute('aria-activedescendant', id(cursor));
  }

  // ---------- pieces ----------
  function makePiece(sq: string, code: string): SVGGElement {
    const g = el('g', { 'data-square': sq, 'data-piece': code }, `tb-piece tb-piece--${code[0]}`);
    const img = el(
      'image',
      { href: pieceUrl(code), x: 0.06, y: 0.06, width: 0.88, height: 0.88, filter: url('piece-shadow') },
      'tb-piece__img',
    );
    g.append(img);
    const { x, y } = squareXY(sq, orientation);
    g.style.transform = translate(x, y);
    return g;
  }

  /**
   * Show `next` at once (reduced motion, restores, a flip). Diffed by square: a piece that
   * stays keeps its node, and a piece that moved reuses the node it left, so its image is
   * never refetched or redecoded and the board never shows an empty frame.
   */
  function renderPiecesInstant(next: Map<string, string>) {
    if (animTimer !== undefined) {
      clearTimeout(animTimer);
      timers.delete(animTimer);
      animTimer = undefined;
    }
    root.classList.remove('tb-board--animating');
    const freed: [string, SVGGElement][] = [];
    for (const [sq, g] of [...pieceEls]) {
      if (next.get(sq) !== g.getAttribute('data-piece')) {
        pieceEls.delete(sq);
        freed.push([sq, g]);
      }
    }
    for (const [sq, code] of next) {
      if (pieceEls.has(sq)) continue;
      const i = freed.findIndex(([, g]) => g.getAttribute('data-piece') === code);
      let g: SVGGElement;
      if (i >= 0) {
        g = freed.splice(i, 1)[0][1];
        g.setAttribute('data-square', sq);
      } else {
        g = makePiece(sq, code);
        piecesLayer.append(g);
      }
      pieceEls.set(sq, g);
    }
    const kept = new Set(pieceEls.values());
    for (const g of [...piecesLayer.children] as SVGGElement[]) if (!kept.has(g)) g.remove();
    for (const [sq, g] of pieceEls) {
      const { x, y } = squareXY(sq, orientation);
      g.style.transform = translate(x, y);
      g.style.opacity = '';
      g.classList.remove('tb-piece--moving', 'tb-piece--captured');
    }
    display = new Map(next);
    updateLabels();
  }

  /** Pieces in motion skip their shadow filter until they land (smooth on phones). */
  const movingToken = new WeakMap<SVGGElement, number>();
  let movingSeq = 0;
  function markMoving(gs: SVGGElement[], ms: number) {
    if (!gs.length) return;
    const token = ++movingSeq;
    for (const g of gs) {
      g.classList.add('tb-piece--moving');
      movingToken.set(g, token);
    }
    later(() => {
      // Only the latest slide for a piece may restore its shadow.
      for (const g of gs) if (movingToken.get(g) === token) g.classList.remove('tb-piece--moving');
    }, ms + 20);
  }

  function animateFor(ms: number) {
    root.classList.add('tb-board--animating');
    if (animTimer !== undefined) {
      clearTimeout(animTimer);
      timers.delete(animTimer);
    }
    animTimer = later(() => {
      animTimer = undefined;
      root.classList.remove('tb-board--animating');
    }, ms + 20);
  }

  /** Diff the displayed placement against `next`, sliding matched pieces and fading the rest. Returns ms or 0. */
  function animateTo(next: Map<string, string>): number {
    const removed: [string, string][] = [];
    const added: [string, string][] = [];
    for (const [sq, code] of display) if (next.get(sq) !== code) removed.push([sq, code]);
    for (const [sq, code] of next) if (display.get(sq) !== code) added.push([sq, code]);
    if (!removed.length && !added.length) return 0;

    const ms = pieceMs();
    animateFor(ms);
    const freed = new Map<string, SVGGElement>();
    for (const [sq] of removed) {
      const g = pieceEls.get(sq);
      pieceEls.delete(sq);
      if (g) freed.set(sq, g);
    }
    const dist = (a: string, b: string) => {
      const p = squareXY(a, 'white');
      const q = squareXY(b, 'white');
      return Math.hypot(p.x - q.x, p.y - q.y);
    };
    const fadeIns: SVGGElement[] = [];
    const moving: SVGGElement[] = [];
    const slides: [SVGGElement, string][] = [];
    for (const [sq, code] of added) {
      let best = -1;
      removed.forEach(([from, c], i) => {
        if (c === code && freed.has(from) && (best < 0 || dist(from, sq) < dist(removed[best][0], sq))) best = i;
      });
      if (best >= 0) {
        const from = removed[best][0];
        const g = freed.get(from)!;
        freed.delete(from);
        g.setAttribute('data-square', sq);
        piecesLayer.append(g); // moving piece paints above the one it lands on
        moving.push(g);
        slides.push([g, sq]);
        pieceEls.set(sq, g);
      } else {
        const g = makePiece(sq, code);
        g.style.opacity = '0';
        piecesLayer.append(g);
        pieceEls.set(sq, g);
        fadeIns.push(g);
      }
    }
    for (const g of freed.values()) {
      g.removeAttribute('data-square');
      g.classList.add('tb-piece--captured');
      moving.push(g);
      later(() => g.remove(), ms);
    }
    markMoving([...moving, ...fadeIns], ms);
    // Re-appending a node drops its style history (a transition from where it was needs a
    // style that was computed there), so take one reflow, then send pieces on their way.
    if (fadeIns.length || slides.length) reflow();
    for (const [g, sq] of slides) {
      const { x, y } = squareXY(sq, orientation);
      g.style.transform = translate(x, y);
    }
    for (const g of fadeIns) g.style.opacity = '';
    display = new Map(next);
    updateLabels();
    return ms;
  }

  function showPosition(next: Map<string, string>, animate: boolean): number {
    if (animate && !prefersReducedMotion()) return animateTo(next);
    renderPiecesInstant(next);
    return 0;
  }

  // ---------- marks: selection, legal targets, drag hover ----------
  function legalFrom(sq: string): Move[] {
    return chess ? movesFrom(chess, sq) : [];
  }

  function isOwn(sq: string): boolean {
    return !!chess && ownAt(chess, sq);
  }

  /** Target square for a tap/drop on `sq`, mapping king→own rook to castling. Null if not legal. */
  function resolveTarget(from: string, sq: string): string | null {
    return chess ? targetFor(chess, from, sq) : null;
  }

  function renderMarks(hover: string | null = null) {
    underLayer.replaceChildren();
    targetsLayer.replaceChildren();
    if (selected) {
      const { x, y } = squareXY(selected, orientation);
      underLayer.append(el('rect', { x, y, width: 1, height: 1 }, 'tb-sel'));
      const seen = new Set<string>();
      for (const m of legalFrom(selected)) {
        if (seen.has(m.to)) continue;
        seen.add(m.to);
        const p = squareXY(m.to, orientation);
        const capture = !!chess?.get(m.to) || m.isEnPassant();
        targetsLayer.append(
          capture
            ? el('circle', { cx: p.x + 0.5, cy: p.y + 0.5, r: 0.43 }, 'tb-target tb-target--capture')
            : el('circle', { cx: p.x + 0.5, cy: p.y + 0.5, r: 0.14 }, 'tb-target'),
        );
      }
    }
    if (hover) {
      const { x, y } = squareXY(hover, orientation);
      underLayer.append(el('rect', { x, y, width: 1, height: 1 }, 'tb-hover'));
    }
  }

  function select(sq: string) {
    selected = sq;
    cursor = sq;
    cursorTouched = true;
    renderCursor();
    renderMarks();
    updateLabels();
    const code = display.get(sq);
    if (code) announce(`Selected ${describePiece(code)} on ${sq}`);
  }

  function deselect() {
    if (!selected) return;
    selected = null;
    renderMarks();
    updateLabels();
  }

  // ---------- spotlight, ring, flashes ----------
  /** Place one light (or switch it off with null), sliding it unless it was off or `instant`. */
  function setLight(n: SVGElement, transform: string | null, instant: boolean) {
    if (transform === null) {
      n.classList.remove('is-on');
      return;
    }
    const wasOn = n.classList.contains('is-on');
    if (!wasOn || instant) n.style.transition = 'none';
    n.style.transform = transform;
    if (!wasOn || instant) {
      reflow();
      n.style.transition = '';
    }
    n.classList.add('is-on');
  }

  /**
   * A move's warm square wash. It never slides across the board (only the pool of light
   * and the piece travel): at a new square it shows there and fades in (micro beat).
   */
  function setTint(n: SVGElement, transform: string | null, instant: boolean) {
    if (transform === null) {
      n.classList.remove('is-on');
      delete n.dataset.at;
      return;
    }
    if (n.classList.contains('is-on') && n.dataset.at === transform) return;
    n.style.transition = 'none';
    n.classList.remove('is-on');
    n.style.transform = transform;
    n.dataset.at = transform;
    reflow();
    if (instant) n.classList.add('is-on');
    n.style.transition = '';
    if (!instant) n.classList.add('is-on');
  }

  function updateLights(instant = false) {
    const centre = (sq: string) => {
      const { x, y } = squareXY(sq, orientation);
      return { x: x + 0.5, y: y + 0.5 };
    };
    const off = (...ns: SVGElement[]) => ns.forEach((n) => setLight(n, null, instant));
    if (hint) {
      const p = centre(hint);
      setLight(glows[0], translate(p.x, p.y, SPOT.hint.glow), instant);
      setLight(holes[0], translate(p.x, p.y, SPOT.hint.pool), instant);
      if (focus && focus !== hint) {
        // A second beam (the checked king at a punchline): smaller, with its own glow.
        const q = centre(focus);
        setLight(glows[1], translate(q.x, q.y, SPOT.focus.glow), instant);
        setLight(holes[1], translate(q.x, q.y, SPOT.focus.second), instant);
      } else off(glows[1], holes[1]);
      tints.forEach((t) => setTint(t, null, instant));
    } else if (lastMove) {
      const a = centre(lastMove[0]);
      const b = centre(lastMove[1]);
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const { pool, stretch, bias, lean } = SPOT.lastMove;
      // An ellipse is symmetric: keep the angle in (-90°, 90°] so it never spins round.
      let angle = (Math.atan2(dy, dx) * 180) / Math.PI;
      if (angle > 90) angle -= 180;
      if (angle <= -90) angle += 180;
      const along = pool + stretch * Math.hypot(dx, dy);
      let cx = a.x + dx * bias;
      let cy = a.y + dy * bias;
      const adx = Math.abs(dx);
      const ady = Math.abs(dy);
      if ((adx === 1 && ady === 2) || (adx === 2 && ady === 1)) {
        const corner = ady > adx ? { x: a.x, y: b.y } : { x: b.x, y: a.y };
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        cx = mid.x + (corner.x - mid.x) * lean;
        cy = mid.y + (corner.y - mid.y) * lean;
        // ...and stands along the knight's long leg, like the comp's upright pool.
        angle = ady > adx ? 90 : 0;
      }
      setLight(holes[0], `translate(${cx}px, ${cy}px) rotate(${angle.toFixed(2)}deg) scale(${along.toFixed(3)}, ${pool})`, instant);
      lastMove.forEach((sq, i) => {
        const { x, y } = squareXY(sq, orientation);
        setTint(tints[i], translate(x, y), instant);
      });
      off(holes[1], ...glows);
    } else if (focus) {
      // Before any move: the board in shadow, one pool of light on the piece that moves first.
      const p = centre(focus);
      const { x, y } = squareXY(focus, orientation);
      setLight(holes[0], translate(p.x, p.y, SPOT.focus.pool), instant);
      setTint(tints[0], translate(x, y), instant);
      setTint(tints[1], null, instant);
      off(holes[1], ...glows);
    } else {
      off(...holes, ...glows);
      tints.forEach((t) => setTint(t, null, instant));
    }
    root.classList.toggle('tb-board--lights-out', !!hint);
    root.classList.toggle('tb-board--spot', !hint && (!!lastMove || !!focus));
    if (focus) root.dataset.focus = focus;
    else delete root.dataset.focus;
    if (hint) {
      const { x, y } = squareXY(hint, orientation);
      const wasOn = ring.hasAttribute('data-square');
      if (!wasOn || instant) ring.style.transition = 'none';
      ring.style.transform = translate(x, y);
      if (!wasOn || instant) {
        reflow();
        ring.style.transition = '';
      }
      ring.setAttribute('data-square', hint);
    } else {
      ring.removeAttribute('data-square');
    }
  }

  function clearFlashes() {
    for (const f of ringLayer.querySelectorAll('.tb-flash')) f.remove();
  }

  function flash(sq: string, tone: 'error' | 'ok') {
    const { x, y } = squareXY(sq, orientation);
    const g = el('g', { 'data-square': sq }, `tb-flash tb-flash--${tone}`);
    g.style.transform = translate(x, y);
    g.append(el('rect', { x: 0.04, y: 0.04, width: 0.92, height: 0.92, rx: 0.07 }));
    ringLayer.append(g);
    later(() => g.remove(), FLASH_MS[tone]);
  }

  // ---------- arrows ----------
  /**
   * One arrow: a round-capped shaft and a soft, round-cornered head. Knight jumps
   * bend in one gentle curve (a quadratic through the corner of their L) instead of
   * a right angle; everything else is straight.
   */
  function arrowShape(a: Arrow): { d: string; head: string; length: number } {
    const p = squareXY(a.from, orientation);
    const q = squareXY(a.to, orientation);
    const A = { x: p.x + 0.5, y: p.y + 0.5 };
    const B = { x: q.x + 0.5, y: q.y + 0.5 };
    const dx = Math.abs(q.x - p.x);
    const dy = Math.abs(q.y - p.y);
    const knight = (dx === 1 && dy === 2) || (dx === 2 && dy === 1);
    // The curve leaves along the long leg and bends into the short one (control
    // point at the corner of the L, as in the comp).
    const C = knight ? (dy > dx ? { x: A.x, y: B.y } : { x: B.x, y: A.y }) : null;
    const unit = (from: { x: number; y: number }, to: { x: number; y: number }) => {
      const l = Math.hypot(to.x - from.x, to.y - from.y);
      return { x: (to.x - from.x) / l, y: (to.y - from.y) / l };
    };
    const u = unit(C ?? A, B);
    const tip = { x: B.x - u.x * ARROW.tipInset, y: B.y - u.y * ARROW.tipInset };
    const base = { x: tip.x - u.x * ARROW.headLen, y: tip.y - u.y * ARROW.headLen };
    // The shaft ends inside the head (the comp's marker is centred on the path end).
    const shaftEnd = { x: tip.x - u.x * ARROW.headLen * 0.5, y: tip.y - u.y * ARROW.headLen * 0.5 };
    const s0 = unit(A, C ?? B);
    const start = { x: A.x + s0.x * ARROW.startInset, y: A.y + s0.y * ARROW.startInset };
    const f = (n: number) => n.toFixed(3);
    let d: string;
    let length: number;
    if (C) {
      d = `M${f(start.x)} ${f(start.y)} Q${f(C.x)} ${f(C.y)} ${f(shaftEnd.x)} ${f(shaftEnd.y)}`;
      length = 0;
      let prev = start;
      for (let i = 1; i <= 24; i++) {
        const t = i / 24;
        const m = 1 - t;
        const pt = {
          x: m * m * start.x + 2 * m * t * C.x + t * t * shaftEnd.x,
          y: m * m * start.y + 2 * m * t * C.y + t * t * shaftEnd.y,
        };
        length += Math.hypot(pt.x - prev.x, pt.y - prev.y);
        prev = pt;
      }
    } else {
      d = `M${f(start.x)} ${f(start.y)} L${f(shaftEnd.x)} ${f(shaftEnd.y)}`;
      length = Math.hypot(shaftEnd.x - start.x, shaftEnd.y - start.y);
    }
    const head = [
      tip,
      { x: base.x - u.y * ARROW.headHalf, y: base.y + u.x * ARROW.headHalf },
      { x: base.x + u.y * ARROW.headHalf, y: base.y - u.x * ARROW.headHalf },
    ]
      .map((n, i) => `${i ? 'L' : 'M'}${f(n.x)} ${f(n.y)}`)
      .join(' ');
    return { d, head: `${head} Z`, length };
  }

  function renderArrows() {
    arrowsLayer.replaceChildren();
    for (const a of arrows) {
      if (a.from === a.to) continue;
      const { d, head, length } = arrowShape(a);
      const g = el('g', { 'data-from': a.from, 'data-to': a.to }, `tb-arrow tb-arrow--${a.tone ?? 'move'}`);
      const shaft = el('path', { d }, 'tb-arrow__shaft');
      if (a.tone === 'plan') {
        // Dashes end flush with the head instead of leaving a gap before it.
        const period = PLAN_DASH + PLAN_GAP;
        shaft.setAttribute('stroke-dasharray', `${PLAN_DASH} ${PLAN_GAP}`);
        shaft.setAttribute('stroke-dashoffset', ((((PLAN_DASH - length) % period) + period) % period).toFixed(3));
      }
      g.append(shaft, el('path', { d: head }, 'tb-arrow__head'));
      arrowsLayer.append(g);
    }
  }

  // ---------- moves ----------
  function emit(m: Uci) {
    pending = true;
    for (const cb of [...listeners]) cb(m);
  }

  function canInput() {
    return interactive && !!chess && !pending && !promo && !destroyed;
  }

  /** Try `from`→`to`. Returns true if it was legal (emitted, or the promotion chooser opened). */
  function attemptMove(from: string, to: string): boolean {
    if (!chess) return false;
    const moves = legalFrom(from).filter((m) => m.to === to);
    if (!moves.length) return false;
    deselect();
    const base = chess;
    if (moves.some((m) => m.promotion)) {
      const shown = new Map(display);
      const pawn = shown.get(from)!;
      shown.delete(from);
      shown.set(to, pawn);
      showPosition(shown, true);
      const { x, y } = squareXY(to, orientation);
      promo = openPromotion(
        squaresBox,
        { col: x, fromTop: y === 0, color: base.turn(), pieceUrl },
        (choice) => {
          promo = null;
          if (destroyed || silentClose) return;
          if (!choice) {
            showPosition(placement(base), true);
            grid.focus({ preventScroll: true });
            return;
          }
          const after = new Chess(base.fen());
          after.move({ from, to, promotion: choice });
          showPosition(placement(after), true);
          grid.focus({ preventScroll: true });
          emit({ from, to, promotion: choice });
        },
      );
      return true;
    }
    const after = new Chess(base.fen());
    after.move({ from, to });
    showPosition(placement(after), true);
    emit({ from, to });
    return true;
  }

  // ---------- pointer input ----------
  const rect = () => svg.getBoundingClientRect();

  function cancelDrag() {
    if (!drag) return;
    const d = drag;
    drag = null;
    try {
      if (grid.hasPointerCapture?.(d.pointerId)) grid.releasePointerCapture(d.pointerId);
    } catch {
      /* capture already gone */
    }
    if (d.active && d.piece) {
      endLift(d.piece);
      const { x, y } = squareXY(d.from, orientation);
      if (!prefersReducedMotion()) {
        animateFor(pieceMs());
        markMoving([d.piece], pieceMs());
      }
      d.piece.style.transform = translate(x, y);
    }
    root.classList.remove('tb-board--dragging');
    renderMarks();
  }

  function endLift(g: SVGGElement) {
    g.classList.remove('tb-piece--dragging');
    g.removeAttribute('filter');
    if (g.parentNode === dragLayer) piecesLayer.append(g);
  }

  function onPointerDown(e: PointerEvent) {
    if (e.button !== 0 || e.isPrimary === false) return;
    if (!canInput()) return;
    root.classList.remove('tb-board--keyboard');
    if (drag) cancelDrag();
    const sq = squareAt(e.clientX, e.clientY, rect(), orientation);
    if (!sq) {
      deselect();
      return;
    }
    if (selected) {
      const to = resolveTarget(selected, sq);
      if (to) {
        e.preventDefault();
        attemptMove(selected, to);
        return;
      }
    }
    if (!isOwn(sq)) {
      deselect();
      return;
    }
    e.preventDefault();
    const wasSelected = selected === sq;
    select(sq);
    drag = {
      from: sq,
      pointerId: e.pointerId,
      x0: e.clientX,
      y0: e.clientY,
      active: false,
      wasSelected,
      piece: pieceEls.get(sq) ?? null,
      hover: null,
    };
    try {
      grid.setPointerCapture(e.pointerId);
    } catch {
      /* not supported (tests) */
    }
    grid.focus({ preventScroll: true });
  }

  function onPointerMove(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const d = drag;
    if (!d.active) {
      if (Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < DRAG_THRESHOLD_PX) return;
      d.active = true;
      root.classList.add('tb-board--dragging');
      if (d.piece) {
        dragLayer.append(d.piece);
        d.piece.classList.add('tb-piece--dragging');
        d.piece.setAttribute('filter', url('lift'));
      }
    }
    e.preventDefault();
    const r = rect();
    const u = pointToUnits(e.clientX, e.clientY, r);
    if (d.piece) d.piece.style.transform = translate(u.x - 0.5, u.y - 0.5);
    const over = squareAt(e.clientX, e.clientY, r, orientation);
    const target = over && over !== d.from ? resolveTarget(d.from, over) : null;
    if (target !== d.hover) {
      d.hover = target;
      renderMarks(target);
    }
  }

  function onPointerUp(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const d = drag;
    if (!d.active) {
      drag = null;
      try {
        grid.releasePointerCapture(d.pointerId);
      } catch {
        /* ignore */
      }
      if (d.wasSelected) deselect();
      return;
    }
    const sq = squareAt(e.clientX, e.clientY, rect(), orientation);
    const to = sq && sq !== d.from ? resolveTarget(d.from, sq) : null;
    if (!to) {
      cancelDrag();
      return;
    }
    drag = null;
    try {
      grid.releasePointerCapture(d.pointerId);
    } catch {
      /* ignore */
    }
    root.classList.remove('tb-board--dragging');
    if (d.piece) endLift(d.piece);
    attemptMove(d.from, to);
  }

  // ---------- keyboard ----------
  const KEY_STEP: Record<string, [number, number]> = {
    ArrowUp: [0, -1],
    ArrowDown: [0, 1],
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
  };

  function onKeyDown(e: KeyboardEvent) {
    // A read-only board (Explore) leaves the keys to the screen, which steps with ←/→.
    if (promo || destroyed || !interactive) return;
    const step = KEY_STEP[e.key];
    if (step) {
      e.preventDefault();
      root.classList.add('tb-board--keyboard');
      const { x, y } = squareXY(cursor, orientation);
      const col = Math.min(7, Math.max(0, x + step[0]));
      const row = Math.min(7, Math.max(0, y + step[1]));
      cursor = squareAtCell(col, row, orientation);
      cursorTouched = true;
      renderCursor();
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      root.classList.add('tb-board--keyboard');
      if (!canInput()) return;
      if (selected) {
        const to = resolveTarget(selected, cursor);
        if (to && attemptMove(selected, to)) return;
        if (cursor === selected) {
          deselect();
          announce('Selection cleared');
          return;
        }
      }
      if (isOwn(cursor)) select(cursor);
      else if (selected) {
        deselect();
        announce('Selection cleared');
      }
      return;
    }
    if (e.key === 'Escape' && (selected || drag)) {
      e.preventDefault();
      cancelDrag();
      deselect();
      announce('Selection cleared');
    }
  }

  grid.addEventListener('pointerdown', onPointerDown);
  grid.addEventListener('pointermove', onPointerMove);
  grid.addEventListener('pointerup', onPointerUp);
  grid.addEventListener('pointercancel', cancelDrag);
  grid.addEventListener('lostpointercapture', (e) => {
    if (drag && e.pointerId === drag.pointerId && drag.active) cancelDrag();
  });
  grid.addEventListener('keydown', onKeyDown);
  grid.addEventListener('contextmenu', (e) => e.preventDefault());
  grid.addEventListener('focus', renderCursor);

  // ---------- initial render ----------
  renderCells();
  renderCursor();

  /** Close the chooser. Silent: the caller is about to replace the position anyway. */
  function closePromo(silent = false) {
    silentClose = silent;
    promo?.cancel();
    promo = null;
    silentClose = false;
  }

  return {
    setPosition(fen, opts = {}) {
      if (destroyed) return Promise.resolve();
      const next = new Chess(fen);
      if (drag) cancelDrag();
      closePromo(true);
      clearFlashes();
      chess = next;
      root.dataset.fen = next.fen();
      pending = false;
      selected = null;
      lastMove = opts.lastMove ?? null;
      const ms = showPosition(placement(next), !!opts.animate);
      renderMarks();
      updateLights();
      if (lastMove) {
        const code = display.get(lastMove[1]);
        if (code) announce(`Last move: ${describePiece(code)} ${lastMove[0]} to ${lastMove[1]}`);
      }
      if (!ms) return Promise.resolve();
      return new Promise<void>((resolve) => {
        waiters.add(resolve);
        later(() => {
          waiters.delete(resolve);
          resolve();
        }, ms);
      });
    },

    setArrows(a) {
      arrows = [...a];
      renderArrows();
    },

    setHighlight(sq, tone: HighlightTone = 'hint') {
      if (sq === null) {
        hint = null;
        focus = null;
      } else if (tone === 'focus') {
        focus = sq;
      } else if (tone === 'hint') {
        hint = sq;
      } else {
        flash(sq, tone);
        if (tone === 'ok') hint = null; // found it: lights come back up
      }
      updateLights();
    },

    setOrientation(s) {
      if (s === orientation) return;
      if (drag) cancelDrag();
      closePromo();
      orientation = s;
      if (!cursorTouched) cursor = s === 'white' ? 'e2' : 'e7';
      renderCells();
      renderPiecesInstant(display);
      renderMarks();
      renderArrows();
      renderCursor();
      updateLights(true);
      clearFlashes();
    },

    setInteractive(on) {
      interactive = on;
      root.classList.toggle('tb-board--interactive', on);
      if (on && pending && chess) {
        // Escape hatch: drop the optimistic move and show the last setPosition FEN again.
        pending = false;
        renderPiecesInstant(placement(chess));
      }
      if (!on) {
        if (drag) cancelDrag();
        closePromo();
        deselect();
      }
    },

    onMove(cb) {
      listeners.push(cb);
    },

    destroy() {
      if (destroyed) return;
      closePromo(true);
      destroyed = true;
      for (const t of timers) clearTimeout(t);
      timers.clear();
      for (const w of waiters) w();
      waiters.clear();
      listeners.length = 0;
      root.remove();
    },
  };
}
