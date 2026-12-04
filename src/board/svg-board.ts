import { Chess, type Move, type Square } from 'chess.js';
import type { Arrow, Side } from '../data/types';
import { FILES, pointToUnits, squareAt, squareAtCell, squareXY } from './geometry';
import { openPromotion, type PromotionChooser } from './promotion';
import type { BoardView, HighlightTone, Uci } from './types';
import './svg-board.css';

const NS = 'http://www.w3.org/2000/svg';
const PIECE_NAMES: Record<string, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const FALLBACK_PIECE_MS = 280;
const DRAG_THRESHOLD_PX = 4;
const FLASH_MS: Record<'error' | 'ok', number> = { error: 400, ok: 560 };
/** Spotlight radius in squares: gentle on the last move, wide in the Drill "lights out" hint. */
const SPOT_SCALE = { lastMove: 1.2, hint: 1.75 };

const PLAN_DASH = 0.2;
const PLAN_GAP = 0.18;

let instanceCount = 0;

export function pieceUrl(code: string): string {
  return `${import.meta.env.BASE_URL}pieces/${code}.webp`;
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

/** Square -> piece code ("wN") for a position. */
function placement(chess: Chess): Map<string, string> {
  const out = new Map<string, string>();
  for (const row of chess.board()) {
    for (const p of row) if (p) out.set(p.square, `${p.color}${p.type.toUpperCase()}`);
  }
  return out;
}

function describePiece(code: string): string {
  return `${code[0] === 'w' ? 'white' : 'black'} ${PIECE_NAMES[code[1].toLowerCase()]}`;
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
 * webp renders. The board never applies a move itself: it emits a legal move,
 * shows it optimistically and ignores further input until the caller answers
 * with setPosition().
 */
export function createSvgBoard(host: HTMLElement): BoardView {
  const uid = `tb-${++instanceCount}`;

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
  for (const [offset, opacity] of [[0, 1], [0.38, 1], [0.7, 0.45], [1, 0]]) {
    holeGrad.append(el('stop', { offset, 'stop-color': 'black', 'stop-opacity': opacity }));
  }
  const mask = el('mask', { id: id('mask'), maskUnits: 'userSpaceOnUse', x: -2, y: -2, width: 12, height: 12 });
  mask.append(el('rect', { x: -2, y: -2, width: 12, height: 12, fill: 'white' }));
  const holes = [0, 1].map(() => el('circle', { r: 1, fill: url('hole') }, 'tb-light'));
  mask.append(...holes);

  // Black pieces get a faint light rim so they read on dark squares.
  const rim = el('filter', { id: id('rim'), x: '-10%', y: '-10%', width: '120%', height: '120%' });
  rim.append(
    el('feMorphology', { in: 'SourceAlpha', operator: 'dilate', radius: 0.013, result: 'grown' }),
    el('feGaussianBlur', { in: 'grown', stdDeviation: 0.006, result: 'soft' }),
    el('feFlood', {}, 'tb-rim-flood'),
    el('feComposite', { in2: 'soft', operator: 'in', result: 'rim' }),
  );
  const rimMerge = el('feMerge');
  rimMerge.append(el('feMergeNode', { in: 'rim' }), el('feMergeNode', { in: 'SourceGraphic' }));
  rim.append(rimMerge);

  const lift = el('filter', { id: id('lift'), x: '-30%', y: '-30%', width: '160%', height: '170%' });
  lift.append(el('feDropShadow', { dx: 0, dy: 0.14, stdDeviation: 0.07 }, 'tb-lift-shadow'));

  const arrowShadow = el('filter', { id: id('arrow-shadow'), x: -1, y: -1, width: 10, height: 10, filterUnits: 'userSpaceOnUse' });
  arrowShadow.append(el('feDropShadow', { dx: 0, dy: 0.02, stdDeviation: 0.03 }, 'tb-arrow-shadow'));

  defs.append(clip, glowGrad, holeGrad, mask, rim, lift, arrowShadow);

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
  const glows = [0, 1].map(() => el('circle', { r: 1, fill: url('glow') }, 'tb-light'));
  glowLayer.append(...glows);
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
  const arrowsLayer = layer('tb-arrows', { filter: url('arrow-shadow') });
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
          const t = el('text', { x: col + 0.07, y: row + 0.23, 'font-size': 0.19 }, tone);
          t.textContent = sq[1];
          coordsLayer.append(t);
        }
        if (row === 7) {
          const t = el('text', { x: col + 0.93, y: row + 0.93, 'font-size': 0.19, 'text-anchor': 'end' }, tone);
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
    const img = el('image', { href: pieceUrl(code), x: 0.03, y: 0.02, width: 0.94, height: 0.94 }, 'tb-piece__img');
    if (code[0] === 'b') img.setAttribute('filter', url('rim'));
    g.append(img);
    const { x, y } = squareXY(sq, orientation);
    g.style.transform = translate(x, y);
    return g;
  }

  function renderPiecesInstant(next: Map<string, string>) {
    piecesLayer.replaceChildren();
    pieceEls.clear();
    for (const [sq, code] of next) {
      const g = makePiece(sq, code);
      pieceEls.set(sq, g);
      piecesLayer.append(g);
    }
    display = new Map(next);
    updateLabels();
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
        const { x, y } = squareXY(sq, orientation);
        g.style.transform = translate(x, y);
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
      later(() => g.remove(), ms);
    }
    if (fadeIns.length) {
      reflow();
      for (const g of fadeIns) g.style.opacity = '';
    }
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
    if (!chess) return [];
    return chess.moves({ square: sq as Square, verbose: true });
  }

  function isOwn(sq: string): boolean {
    const p = chess?.get(sq as Square);
    return !!p && p.color === chess!.turn();
  }

  /** Target square for a tap/drop on `sq`, mapping king→own rook to castling. Null if not legal. */
  function resolveTarget(from: string, sq: string): string | null {
    if (!chess) return null;
    const moves = legalFrom(from);
    if (moves.some((m) => m.to === sq)) return sq;
    const p = chess.get(from as Square);
    const t = chess.get(sq as Square);
    if (p?.type === 'k' && t?.type === 'r' && t.color === p.color) {
      const kingside = sq[0] > from[0];
      const castle = moves.find((m) => (kingside ? m.isKingsideCastle() : m.isQueensideCastle()));
      if (castle) return castle.to;
    }
    return null;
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
  function placeLight(i: number, sq: string | null, scale: number, instant: boolean) {
    const pair = [glows[i], holes[i]];
    if (!sq) {
      for (const n of pair) n.classList.remove('is-on');
      return;
    }
    const { x, y } = squareXY(sq, orientation);
    const t = translate(x + 0.5, y + 0.5, scale);
    const wasOn = glows[i].classList.contains('is-on');
    for (const n of pair) {
      if (!wasOn || instant) n.style.transition = 'none';
      n.style.transform = t;
    }
    if (!wasOn || instant) {
      reflow();
      for (const n of pair) n.style.transition = '';
    }
    for (const n of pair) n.classList.add('is-on');
  }

  function updateLights(instant = false) {
    const spots = hint ? [hint, hint] : lastMove ? [lastMove[0], lastMove[1]] : [];
    const scale = hint ? SPOT_SCALE.hint : SPOT_SCALE.lastMove;
    placeLight(0, spots[0] ?? null, scale, instant);
    placeLight(1, spots[1] ?? null, scale, instant);
    root.classList.toggle('tb-board--lights-out', !!hint);
    root.classList.toggle('tb-board--spot', !hint && !!lastMove);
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
  function renderArrows() {
    arrowsLayer.replaceChildren();
    for (const a of arrows) {
      if (a.from === a.to) continue;
      const p = squareXY(a.from, orientation);
      const q = squareXY(a.to, orientation);
      const A = { x: p.x + 0.5, y: p.y + 0.5 };
      const B = { x: q.x + 0.5, y: q.y + 0.5 };
      const dx = Math.abs(q.x - p.x);
      const dy = Math.abs(q.y - p.y);
      const knight = (dx === 1 && dy === 2) || (dx === 2 && dy === 1);
      // Knight jumps bend once, along the long leg first.
      const pts = knight ? [A, dy > dx ? { x: A.x, y: B.y } : { x: B.x, y: A.y }, B] : [A, B];
      const prev = pts[pts.length - 2];
      const len = Math.hypot(B.x - prev.x, B.y - prev.y);
      const ux = (B.x - prev.x) / len;
      const uy = (B.y - prev.y) / len;
      const headLen = 0.38;
      const headHalf = 0.22;
      const tip = { x: B.x - ux * 0.12, y: B.y - uy * 0.12 };
      const base = { x: tip.x - ux * headLen, y: tip.y - uy * headLen };
      const shaftEnd = { x: tip.x - ux * headLen * 0.8, y: tip.y - uy * headLen * 0.8 };
      // Start a little off the centre so the moving piece stays visible.
      const first = pts[1];
      const fl = Math.hypot(first.x - A.x, first.y - A.y);
      const start = { x: A.x + ((first.x - A.x) / fl) * 0.22, y: A.y + ((first.y - A.y) / fl) * 0.22 };
      const mid = pts.slice(1, -1);
      const f = (n: number) => n.toFixed(3);
      const d = [`M${f(start.x)} ${f(start.y)}`, ...mid.map((m) => `L${f(m.x)} ${f(m.y)}`), `L${f(shaftEnd.x)} ${f(shaftEnd.y)}`].join(' ');
      const head = [
        tip,
        { x: base.x - uy * headHalf, y: base.y + ux * headHalf },
        { x: base.x + uy * headHalf, y: base.y - ux * headHalf },
      ]
        .map((n) => `${f(n.x)},${f(n.y)}`)
        .join(' ');
      const g = el('g', { 'data-from': a.from, 'data-to': a.to }, `tb-arrow tb-arrow--${a.tone ?? 'move'}`);
      const shaft = el('path', { d }, 'tb-arrow__shaft');
      if (a.tone === 'plan') {
        // Dashes end flush with the head instead of leaving a gap before it.
        const line = [start, ...mid, shaftEnd];
        let total = 0;
        for (let i = 1; i < line.length; i++) total += Math.hypot(line[i].x - line[i - 1].x, line[i].y - line[i - 1].y);
        const period = PLAN_DASH + PLAN_GAP;
        shaft.setAttribute('stroke-dasharray', `${PLAN_DASH} ${PLAN_GAP}`);
        shaft.setAttribute('stroke-dashoffset', f((((PLAN_DASH - total) % period) + period) % period));
      }
      g.append(shaft, el('polygon', { points: head }, 'tb-arrow__head'));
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
      if (!prefersReducedMotion()) animateFor(pieceMs());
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
