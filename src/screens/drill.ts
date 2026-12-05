import type { AppContext, ScreenParams } from '../app/context';
import { createSvgBoard } from '../board/svg-board';
import type { BoardView, Uci } from '../board/types';
import { canUseWebGL, FALLBACK_NOTE, NO_WEBGL_NOTE } from '../board3d/webgl';
import { expandLine } from '../data/expand';
import type { Arrow, Opening, Ply, Side, Trap } from '../data/types';
import { expectedSan, hintSquare, pickLine, startDrill, submit, type DrillState, type SubmitResult } from '../drill/engine';
import { cardId, dueCards, isDue, newCard, review, studyDaysUntil, type Card, type Grade } from '../srs/schedule';
import { h } from '../ui/dom';
import { loadingPill, reveal3d, start3d } from '../ui/lazy3d';
import { openingPicker } from '../ui/sheet';
import '../ui/explore.css';
import '../ui/drill.css';
import { findLine, lineLabel, missing, moveLabel, openingFamily, reducedMotion, walk, type Walk } from './explore';
import { placeholder } from './placeholder';

/**
 * Pause before the opponent's reply (and before a revealed answer) plays. It is time,
 * not movement, so it stays with reduced motion (the pieces still jump): it keeps the
 * "Correct" moment and keeps your move apart from the reply.
 */
export const BEAT_MS = 500;
/** A card whose interval reaches this many days counts as mastered (as in srs/schedule). */
export const MASTERED_DAYS = 21;
/** A drill lineId of this form drills a trap: `trap-<trapId>`. */
export const TRAP_PREFIX = 'trap-';

const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;

/** One line (or trap) to drill. */
export interface DrillTarget {
  opening: Opening;
  /** The line id ("main", "two-knights") or `trap-<id>`. */
  lineId: string;
  /** "Main line", the sideline's name, or the trap's name. */
  name: string;
  /** "C54 · Main line": ECO, family, line (shown uppercase). */
  label: string;
  plies: Ply[];
  /** Set for trap drills: they write no SRS card. */
  trap: Trap | null;
}

const sideName = (s: Side) => (s === 'white' ? 'White' : 'Black');

/** The grade in plain words. */
export function gradeWords(g: Grade): string {
  return g === 2 ? 'Clean — no hints' : g === 1 ? 'Needed a hint' : 'Needed the answer';
}

/**
 * When a card comes back: "Back in 10 minutes", "Back in 7 hours" (later today), "Back
 * tomorrow", "Back in 3 days". Days count study days (srs/schedule), so a line due from
 * 04:00 tomorrow reads "tomorrow", not "in 7 hours".
 */
export function backIn(due: number, now: number): string {
  const ms = Math.max(0, due - now);
  if (ms < HOUR_MS) {
    const m = Math.max(1, Math.round(ms / MINUTE_MS));
    return `Back in ${m} ${m === 1 ? 'minute' : 'minutes'}`;
  }
  const d = studyDaysUntil(now, due);
  if (d <= 0) {
    const hrs = Math.round(ms / HOUR_MS);
    return `Back in ${hrs} ${hrs === 1 ? 'hour' : 'hours'}`;
  }
  return d === 1 ? 'Back tomorrow' : `Back in ${d} days`;
}

/** "6. ?" / "6… ?" for the ply to find (0-based index). */
export function promptLabel(i: number): { no: string; rest: string } {
  const no = Math.floor(i / 2) + 1;
  return { no: i % 2 === 0 ? `${no}.` : `${no}…`, rest: '?' };
}

/** A line of the opening as a drill target, or null if the opening has no such line. */
export function lineTarget(o: Opening, lineId: string | undefined): DrillTarget | null {
  const line = findLine(o, lineId);
  if (!line) return null;
  return {
    opening: o,
    lineId: line.id,
    name: line.id === o.main.id ? 'Main line' : line.name,
    label: lineLabel(o, line),
    plies: expandLine(o, line.id),
    trap: null,
  };
}

/** A trap as a drill target: its moves from the start position up to and including the punchline. */
export function trapTarget(o: Opening, trapId: string): DrillTarget | null {
  const trap = o.traps.find((t) => t.id === trapId);
  if (!trap) return null;
  return {
    opening: o,
    lineId: `${TRAP_PREFIX}${trap.id}`,
    name: trap.name,
    label: [o.eco, openingFamily(o), trap.name].filter(Boolean).join(' · '),
    plies: trap.moves.slice(0, trap.punchlinePly + 1),
    trap,
  };
}

/** Resolve a route lineId (a line or `trap-<id>`). */
export function resolveTarget(o: Opening, lineId: string | undefined): DrillTarget | null {
  if (lineId?.startsWith(TRAP_PREFIX)) return trapTarget(o, lineId.slice(TRAP_PREFIX.length));
  return lineTarget(o, lineId);
}

/** Every due line across openings, most overdue first (advanced openings only if allowed). */
export function dueTargets(ctx: AppContext): DrillTarget[] {
  const due = dueCards(Object.values(ctx.state.cards), ctx.now(), {
    includeAdvanced: ctx.state.settings.includeAdvanced,
  });
  const out: DrillTarget[] = [];
  for (const c of due) {
    const [oid, lineId] = c.id.split('/');
    const o = ctx.openings.find((x) => x.id === oid);
    const t = o ? lineTarget(o, lineId) : null;
    if (t) out.push(t);
  }
  return out;
}

/**
 * The next line to learn when nothing is due: the main line of the first opening (in
 * list order, advanced ones only if allowed) that has no card for it; failing that,
 * the first unlearned line anywhere.
 */
export function nextUnlearned(ctx: AppContext): DrillTarget | null {
  const allowed = ctx.openings.filter((o) => ctx.state.settings.includeAdvanced || !o.advanced);
  const has = (o: Opening, id: string) => !!ctx.state.cards[cardId(o.id, id)];
  const o = allowed.find((x) => !has(x, x.main.id));
  if (o) return lineTarget(o, o.main.id);
  for (const x of allowed) {
    const l = x.sidelines.find((s) => !has(x, s.id));
    if (l) return lineTarget(x, l.id);
  }
  return null;
}

type Mode = 'due' | 'opening' | 'line' | 'trap';
type Phase = 'intro' | 'play' | 'result';

/** What the text under the board says right now. */
interface Teach {
  kicker: string;
  /** Move-style line: a gold number and the rest, or plain words. */
  move: { no?: string; rest: string; tone?: 'gold' | 'plain' };
  text: string;
  /** Recent plies with their ideas, each prefixed with its move ("3. Bc4", "3… Bc5"). */
  notes?: { move: string; idea: string }[];
}

/**
 * Drill: play your side of a line from memory. A wrong move (or Hint) turns the
 * lights out on everything but the piece to move; a second miss (or Show answer)
 * plays the answer. The result is graded and scheduled with the SRS.
 *
 * Routes: `#/drill` (every due line, most overdue first), `#/drill/:openingId`
 * (pickLine), `#/drill/:openingId/:lineId`, `#/drill/:openingId/trap-<trapId>`.
 */
export function mount(el: HTMLElement, params: ScreenParams, ctx: AppContext): () => void {
  const fail = (note: string, title?: string, extra?: HTMLElement) => {
    const root = missing(note, extra, { mode: 'Drill', title });
    el.append(root);
    return () => root.remove();
  };

  // ---------- what to drill ----------
  let mode: Mode;
  let first: DrillTarget | null;
  const o0 = params.openingId ? ctx.openings.find((x) => x.id === params.openingId) : undefined;
  if (!params.openingId) {
    mode = 'due';
    first = dueTargets(ctx)[0] ?? null;
    if (!first) return mountNothingDue(el, ctx);
  } else {
    if (!o0) return fail(`There is no opening called “${params.openingId}”.`);
    if (params.lineId) {
      mode = params.lineId.startsWith(TRAP_PREFIX) ? 'trap' : 'line';
      first = resolveTarget(o0, params.lineId);
      const trapId = params.lineId.slice(TRAP_PREFIX.length);
      const againstTrap = mode === 'trap' ? o0.traps.find((t) => t.id === trapId && t.side === 'against') : undefined;
      if (againstTrap) {
        // Drilling a trap set against you would rehearse the mistake; the main line teaches how to avoid it.
        return fail(
          `“${againstTrap.name}” is a trap set against you, so there is nothing to drill: you would be practising the mistake. Watch it in the Gambit Room, then drill the main line.`,
          'Not a trap to drill',
          h('a', { class: 'btn btn--primary', href: `#/drill/${o0.id}/${o0.main.id}` }, 'Drill the main line'),
        );
      }
      if (!first) {
        const what = mode === 'trap' ? 'trap' : 'line';
        return fail(
          `The ${o0.name} has no ${what} called “${mode === 'trap' ? params.lineId.slice(TRAP_PREFIX.length) : params.lineId}”.`,
          mode === 'trap' ? 'Trap not found' : 'Line not found',
          h('a', { class: 'btn btn--primary', href: `#/drill/${o0.id}` }, `Drill the ${o0.name}`),
        );
      }
    } else {
      mode = 'opening';
      first = lineTarget(o0, pickLine(o0, ctx.state.cards, ctx.now()));
    }
  }

  // ---------- DOM ----------
  const label = h('p', { class: 't-label explore__label drill__label' });
  const brand = h('span', { class: 'wordmark explore__brand', 'aria-hidden': 'true' }, 'Trapdoor');
  const titleName = h('span', { class: 'explore__name' });
  // Phone: the opening pill opens the opening sheet (target is set before it can be clicked).
  const picker = openingPicker(ctx, () => target.opening.id);
  const title = h('h1', { class: 'explore__title drill__title', tabindex: -1 }, titleName, picker.button);
  const head = h('header', { class: 'explore__head drill__head' }, brand, h('div', { class: 'drill__meta' }, label), title);

  const countLine = h('span', { class: 'drill__line' });
  const countMove = h('span', { class: 'drill__count-move' });
  const countSession = h('span', { class: 'drill__count-session' });
  const fill = h('span', { class: 'drill__fill' });
  const bar = h('div', { class: 'drill__bar', role: 'progressbar', 'aria-valuemin': 0, 'aria-label': 'Moves played' }, fill);
  const progress = h(
    'div',
    { class: 'drill__progress' },
    h('p', { class: 'drill__count' }, countLine, countMove, countSession),
    bar,
  );

  const boardHost = h('div', { class: 'drill__board' });

  const kicker = h('p', { class: 't-label drill__kicker' });
  const moveNo = h('span', { class: 'drill__no' });
  const moveRest = h('span', { class: 'drill__rest' });
  const move = h('p', { class: 'drill__move' }, moveNo, moveRest);
  const text = h('p', { class: 'drill__text' });
  const notes = h('div', { class: 'drill__notes' });
  const mastered = h(
    'p',
    { class: 'drill__mastered', hidden: true },
    h('span', { class: 'drill__mastered-mark', 'aria-hidden': 'true' }),
    'Line mastered',
  );
  const teach = h('div', { class: 'drill__teach', 'aria-live': 'polite' }, kicker, move, mastered, text, notes);

  const list = h('div', { class: 'mlist drill__list' });
  const listEmpty = h('p', { class: 'mlist__empty' }, 'Your moves appear here.');
  const listBox = h(
    'section',
    { class: 'drill__moves', 'aria-labelledby': 'drill-moves' },
    h('h2', { class: 'sr-only', id: 'drill-moves' }, 'Moves played'),
    listEmpty,
    list,
  );

  // 2D / 3D: 2D is the default; 3D needs WebGL (three.js loads only when it is chosen).
  const webgl = canUseWebGL();
  const view2d = h('button', { type: 'button', class: 'drill__seg-btn', 'aria-pressed': 'true' }, '2D');
  const view3d = h(
    'button',
    { type: 'button', class: 'drill__seg-btn', 'aria-pressed': 'false', disabled: !webgl, 'aria-describedby': 'drill-3d-note' },
    '3D',
  );
  const viewNote = h('p', { class: 'drill__view-note', id: 'drill-3d-note' }, webgl ? '' : NO_WEBGL_NOTE);
  viewNote.hidden = webgl;
  const viewToggle = h(
    'div',
    { class: 'drill__view' },
    h('div', { class: 'drill__seg', role: 'group', 'aria-label': 'Board' }, view2d, view3d),
    viewNote,
  );
  const boardLoading = loadingPill('drill__board-loading');

  const arrow = () => h('span', { class: 'btn__arrow', 'aria-hidden': 'true' }, '→');
  const exploreFirst = h('a', { class: 'btn btn--secondary drill__explore' }, 'Explore first');
  const startBtn = h('button', { type: 'button', class: 'btn btn--primary drill__start' }, 'Start drill', arrow());
  const hintBtn = h('button', { type: 'button', class: 'btn btn--secondary drill__hint' }, 'Hint');
  const answerBtn = h('button', { type: 'button', class: 'btn btn--secondary drill__answer' }, 'Show answer');
  const backLink = h('a', { class: 'btn btn--secondary drill__back' }, 'Back to Explore');
  const nextLabel = h('span', {});
  const nextBtn = h('button', { type: 'button', class: 'btn btn--primary drill__next' }, nextLabel, arrow());
  const nav = h('div', { class: 'drill__nav' }, exploreFirst, startBtn, hintBtn, answerBtn, backLink, nextBtn);

  const root = h(
    'div',
    { class: 'drill', 'data-mode': mode },
    h('div', { class: 'drill__stage' }, boardHost, teach),
    h('aside', { class: 'drill__panel', 'aria-label': 'Drill' }, head, progress, listBox, viewToggle, nav),
  );
  el.append(root);

  // ---------- the board: 2D, or 3D on request ----------
  /** What the board shows, so a swap to the other board keeps it all. */
  const shownState = {
    fen: null as string | null,
    lastMove: undefined as [string, string] | undefined,
    orientation: 'white' as Side,
    hint: null as string | null,
    arrows: [] as Arrow[],
    interactive: false,
  };
  const moveListeners: ((m: Uci) => void)[] = [];
  let current: BoardView = createSvgBoard(boardHost);
  let kind: '2d' | '3d' = '2d';
  let slot3d: HTMLElement | null = null;
  let finishReveal: (() => void) | null = null;
  let swapGen = 0;
  let unmounted = false;
  boardHost.append(boardLoading);

  const attach = (b: BoardView) =>
    b.onMove((m) => {
      if (b === current) for (const cb of moveListeners) cb(m);
    });
  attach(current);

  /** The screen talks to this; it forwards to whichever board is up and remembers the state. */
  const board: BoardView = {
    setPosition(fen, opts) {
      shownState.fen = fen;
      shownState.lastMove = opts?.lastMove;
      return current.setPosition(fen, opts);
    },
    setArrows(a) {
      shownState.arrows = [...a];
      current.setArrows(a);
    },
    setHighlight(sq, tone = 'hint') {
      if (sq === null || tone === 'ok') shownState.hint = null;
      else if (tone === 'hint') shownState.hint = sq;
      current.setHighlight(sq, tone);
    },
    setOrientation(s) {
      shownState.orientation = s;
      current.setOrientation(s);
    },
    setInteractive(on) {
      shownState.interactive = on;
      current.setInteractive(on);
    },
    onMove(cb) {
      moveListeners.push(cb);
    },
    destroy() {
      current.destroy();
    },
  };
  board.setInteractive(false);

  /** Put `next` up in place of the current board, showing exactly what it showed; `retire` drops the old one. */
  function adopt(next: BoardView, retire: (old: BoardView) => void = (old) => old.destroy()): void {
    const hadFocus = boardHost.contains(document.activeElement);
    next.setOrientation(shownState.orientation);
    if (shownState.fen) void next.setPosition(shownState.fen, { lastMove: shownState.lastMove });
    next.setArrows(shownState.arrows);
    if (shownState.hint) next.setHighlight(shownState.hint, 'hint');
    next.setInteractive(shownState.interactive);
    const old = current;
    current = next;
    attach(next);
    retire(old);
    if (hadFocus) focusBoard();
  }

  function renderView(): void {
    view2d.setAttribute('aria-pressed', String(kind === '2d'));
    view3d.setAttribute('aria-pressed', String(kind === '3d'));
  }

  function setViewNote(text: string): void {
    viewNote.textContent = text;
    viewNote.hidden = !text;
  }

  /** Swap boards in place. 3D loads three.js on demand; if that or WebGL fails, 2D stays with a note. */
  async function useBoard(mode: '2d' | '3d'): Promise<void> {
    const my = ++swapGen;
    boardLoading.hidden = true;
    finishReveal?.();
    finishReveal = null;
    if (mode === '2d') {
      kind = '2d';
      renderView();
      if (!slot3d) return;
      const slot = slot3d;
      slot3d = null;
      if (!slot.classList.contains('drill__board3d--loading')) adopt(createSvgBoard(boardHost));
      slot.remove();
      return;
    }
    if (kind === '3d') return;
    kind = '3d';
    renderView();
    boardLoading.hidden = false;
    const { slot, ready } = start3d(boardHost, 'drill__board3d');
    slot3d = slot;
    try {
      const b = await ready;
      if (my !== swapGen || unmounted) {
        b.destroy();
        return;
      }
      // The 3D canvas fades in over the 2D board, which leaves once it is covered.
      adopt(b, (old) => (finishReveal = reveal3d(slot, 'drill__board3d', () => old.destroy())));
      boardLoading.hidden = true;
    } catch (err) {
      if (slot3d === slot) slot3d = null;
      if (my !== swapGen || unmounted) return;
      // 2D for this visit only: the saved choice stays '3d', so the next visit tries again
      // (a dropped connection should not undo the player's choice).
      console.warn('3D board: falling back to 2D.', err);
      kind = '2d';
      boardLoading.hidden = true;
      renderView();
      setViewNote(FALLBACK_NOTE);
    }
  }

  function chooseBoard(mode: '2d' | '3d'): void {
    if (mode === '3d' && !webgl) return;
    if (ctx.state.settings.boardMode !== mode) {
      ctx.state.settings.boardMode = mode;
      ctx.save();
    }
    if (webgl) setViewNote('');
    void useBoard(mode);
  }
  view2d.addEventListener('click', () => chooseBoard('2d'));
  view3d.addEventListener('click', () => chooseBoard('3d'));

  // ---------- state ----------
  let target: DrillTarget = first!;
  let path: Walk = walk(target.plies);
  let player: Side = target.opening.side;
  let state: DrillState | null = null;
  let phase: Phase = 'intro';
  let busy = false;
  let gen = 0;
  /** How each of the player's plies went (index → mark). */
  let marks = new Map<number, 'hinted' | 'revealed'>();
  let teachState: Teach = { kicker: '', move: { rest: '' }, text: '' };
  let session = 1;
  /** `mastered`: the new interval is at least 21 days; `firstMastered`: this review crossed that line. */
  let result: { grade: Grade; card: Card | null; mastered: boolean; firstMastered: boolean } | null = null;

  const timers = new Set<number>();
  const wait = (ms: number) =>
    new Promise<void>((resolve) => {
      const t = window.setTimeout(() => {
        timers.delete(t);
        resolve();
      }, ms);
      timers.add(t);
    });
  const beat = () => BEAT_MS;

  const isPlayerPly = (i: number) => i % 2 === (player === 'white' ? 0 : 1);
  const playerTotal = () => target.plies.filter((_, i) => isPlayerPly(i)).length;
  /** Plies on the board right now (the displayed position). */
  let shown = 0;

  // ---------- rendering ----------
  function renderHead(): void {
    label.textContent = target.label;
    titleName.textContent = target.opening.name;
    picker.name.textContent = target.opening.name;
    countLine.textContent = target.name;
    root.dataset.opening = target.opening.id;
    root.dataset.line = target.lineId;
    exploreFirst.setAttribute('href', exploreHref());
    backLink.setAttribute('href', exploreHref());
  }

  function exploreHref(): string {
    const o = target.opening;
    if (target.trap) return `#/explore/${o.id}`;
    return target.lineId === o.main.id ? `#/explore/${o.id}` : `#/explore/${o.id}/${target.lineId}`;
  }

  function renderProgress(): void {
    const total = playerTotal();
    const done = target.plies.slice(0, shown).filter((_, i) => isPlayerPly(i)).length;
    const current = phase === 'result' ? total : Math.min(total, done + 1);
    countMove.textContent = `Move ${current} of ${total}`;
    if (mode === 'due') {
      const remaining = phase === 'result' ? dueTargets(ctx).length : dueTargets(ctx).length - 1;
      countSession.textContent = `Line ${session} of ${session + Math.max(0, remaining)}`;
      countSession.hidden = false;
    } else {
      countSession.hidden = true;
    }
    fill.style.transform = `scaleX(${total ? done / total : 0})`;
    bar.setAttribute('aria-valuemax', String(total));
    bar.setAttribute('aria-valuenow', String(done));
  }

  function renderList(): void {
    const awaiting = phase === 'play' && !busy && !!state && !state.done;
    const count = awaiting ? shown + 1 : shown;
    listEmpty.hidden = count > 0;
    const rows: HTMLElement[] = [];
    let current: HTMLElement | null = null;
    for (let i = 0; i < count; i += 2) {
      const cells: HTMLElement[] = [h('span', { class: 'mnum', 'aria-hidden': 'true' }, `${i / 2 + 1}.`)];
      for (const j of [i, i + 1]) {
        if (j >= count) break;
        const ask = awaiting && j === shown;
        const p = target.plies[j];
        const mark = marks.get(j);
        const cell = h(
          'span',
          {
            class: `mv mv--static${j % 2 ? ' mv--black' : ''}${mark ? ` mv--${mark}` : ''}`,
            'data-ply': j,
            'aria-label': ask ? 'Your move' : moveLabel(j, p.san) + (mark === 'hinted' ? ' (after a hint)' : mark === 'revealed' ? ' (shown)' : ''),
          },
          ask ? '?' : p.san,
        );
        if (ask || (!awaiting && j === count - 1)) current = cell;
        cells.push(cell);
      }
      rows.push(h('div', { class: 'mrow' }, ...cells));
    }
    list.replaceChildren(...rows);
    if (current) {
      current.classList.add('is-current');
      current.setAttribute('aria-current', 'step');
      scrollIntoList(current);
    }
  }

  function scrollIntoList(cur: HTMLElement): void {
    if (typeof list.scrollTo !== 'function') return;
    const behavior: ScrollBehavior = reducedMotion() ? 'auto' : 'smooth';
    if (list.scrollWidth > list.clientWidth + 1) {
      list.scrollTo({ left: Math.max(0, cur.offsetLeft - (list.clientWidth - cur.offsetWidth) / 2), behavior });
    } else if (list.scrollHeight > list.clientHeight + 1) {
      const pad = 8;
      if (cur.offsetTop + cur.offsetHeight + pad > list.scrollTop + list.clientHeight) {
        list.scrollTo({ top: cur.offsetTop + cur.offsetHeight + pad - list.clientHeight, behavior });
      }
    }
  }

  function renderTeach(): void {
    const t = teachState;
    kicker.textContent = t.kicker;
    kicker.hidden = !t.kicker;
    moveNo.textContent = t.move.no ?? '';
    moveNo.hidden = !t.move.no;
    moveRest.textContent = t.move.rest;
    move.dataset.tone = t.move.tone ?? 'gold';
    text.textContent = t.text;
    text.hidden = !t.text;
    notes.replaceChildren(
      ...(t.notes ?? []).map((n) =>
        h('p', { class: 'drill__note' }, h('span', { class: 'drill__note-move' }, n.move), h('span', { class: 'drill__note-idea' }, n.idea)),
      ),
    );
    notes.hidden = !t.notes?.length;
    mastered.hidden = !(phase === 'result' && result?.mastered);
  }

  function renderNav(): void {
    const intro = phase === 'intro';
    const play = phase === 'play';
    const res = phase === 'result';
    exploreFirst.hidden = !intro;
    startBtn.hidden = !intro;
    hintBtn.hidden = !play;
    answerBtn.hidden = !play;
    backLink.hidden = !res;
    nextBtn.hidden = !res;
    const canAct = play && !busy && !!state && !state.done;
    hintBtn.disabled = !canAct || (state?.misses ?? 0) > 0;
    answerBtn.disabled = !canAct;
    if (res) nextLabel.textContent = nextText();
  }

  function render(): void {
    root.dataset.phase = phase;
    root.classList.toggle('drill--lights-out', phase === 'play' && !busy && (state?.misses ?? 0) > 0);
    root.classList.toggle('drill--mastered', phase === 'result' && !!result?.mastered);
    root.classList.toggle('drill--mastered-first', phase === 'result' && !!result?.firstMastered);
    renderProgress();
    renderList();
    renderTeach();
    renderNav();
  }

  function setTeach(t: Teach): void {
    teachState = t;
    renderTeach();
  }

  const noteFor = (i: number) => ({ move: moveLabel(i, target.plies[i].san, target.plies[i].glyph), idea: target.plies[i].idea });

  function promptTeach(extra?: string): Teach {
    const i = state!.index;
    const { no, rest } = promptLabel(i);
    // The last two plies (usually your move and their reply) as a recap, never the one to find.
    const recent = [shown - 2, shown - 1].filter((j) => j >= 0).map(noteFor);
    return { kicker: '', move: { no, rest, tone: 'gold' }, text: extra ?? `Your move as ${sideName(player)}.`, notes: recent };
  }

  // ---------- flow ----------
  function load(t: DrillTarget): void {
    gen++;
    target = t;
    path = walk(t.plies);
    player = t.opening.side;
    state = null;
    phase = 'intro';
    busy = false;
    marks = new Map();
    result = null;
    shown = 0;
    board.setInteractive(false);
    board.setOrientation(player);
    board.setHighlight(null);
    board.setArrows([]);
    void board.setPosition(path.fens[0]);
    renderHead();
    const total = playerTotal();
    const moves = `${total} ${total === 1 ? 'move' : 'moves'}`;
    const lights = 'Miss one and the lights go out, all but the piece to move.';
    setTeach({
      kicker: `${t.trap ? 'Trap · ' : ''}You play ${sideName(player)}`,
      move: { rest: t.name, tone: 'plain' },
      text: t.trap
        ? `Play ${sideName(player)}’s ${moves} to spring it, from memory. ${lights}`
        : `Play your ${moves} from memory. ${lights}`,
      notes: [],
    });
    render();
  }

  async function start(): Promise<void> {
    if (phase !== 'intro') return;
    const my = ++gen;
    state = startDrill(target.plies, player);
    phase = 'play';
    shown = 0;
    if (state.index === 1) {
      // Black: White's first move plays in.
      busy = true;
      setTeach({ kicker: `You play ${sideName(player)}`, move: { rest: 'White moves', tone: 'plain' }, text: '', notes: [] });
      render();
      await wait(beat());
      if (my !== gen) return;
      shown = 1;
      await board.setPosition(path.fens[1], { lastMove: path.moves[0], animate: true });
      if (my !== gen) return;
    }
    if (state.done) return finish();
    prompt();
    focusBoard();
  }

  function focusBoard(): void {
    root.querySelector<HTMLElement>('.tb-grid, .tb3-surface')?.focus({ preventScroll: true });
  }

  function prompt(extra?: string): void {
    busy = false;
    board.setArrows([]);
    board.setInteractive(true);
    setTeach(promptTeach(extra));
    render();
  }

  const restoreArgs = (i: number) => ({ lastMove: i > 0 ? path.moves[i - 1] : undefined });

  /** Lights out: restore the position and light only the piece to move. */
  function lightsOut(wrongSq: string | null): void {
    const i = state!.index;
    void board.setPosition(path.fens[i], restoreArgs(i));
    if (wrongSq) board.setHighlight(wrongSq, 'error');
    board.setHighlight(hintSquare(state!), 'hint');
    board.setInteractive(true);
    marks.set(i, 'hinted');
    prompt(wrongSq ? 'Not quite. Look at the lit piece.' : 'Look at the lit piece.');
  }

  /** The player's ply `i` is on the board (found or revealed); then the reply, then the next prompt. */
  async function advance(i: number, res: SubmitResult, how: 'correct' | 'reveal'): Promise<void> {
    const my = ++gen;
    busy = true;
    board.setInteractive(false);
    const ply = target.plies[i];
    const label = moveLabel(i, ply.san, ply.glyph);
    if (how === 'reveal') {
      void board.setPosition(path.fens[i], restoreArgs(i));
      board.setHighlight(null);
      shown = i;
      setTeach({ kicker: 'The answer', move: { rest: label, tone: 'gold' }, text: '', notes: [] });
      render();
      await wait(beat());
      if (my !== gen) return;
      shown = i + 1;
      board.setArrows(ply.arrows ?? []);
      setTeach({ kicker: 'The answer', move: { rest: label, tone: 'gold' }, text: ply.idea, notes: [] });
      render();
      await board.setPosition(path.fens[i + 1], { lastMove: path.moves[i], animate: true });
      if (my !== gen) return;
      // A revealed answer deserves a moment longer on screen before the reply.
      await wait(beat());
      if (my !== gen) return;
    } else {
      shown = i + 1;
      void board.setPosition(path.fens[i + 1], { lastMove: path.moves[i], animate: true });
      board.setHighlight(path.moves[i][1], 'ok');
      board.setArrows(ply.arrows ?? []);
      const kick = marks.get(i) === 'hinted' ? 'Found it' : 'Correct';
      setTeach({ kicker: kick, move: { rest: label, tone: 'gold' }, text: ply.idea, notes: [] });
      render();
    }
    if (res.opponentReply !== undefined) {
      await wait(beat());
      if (my !== gen) return;
      const r = i + 1;
      shown = r + 1;
      board.setArrows([]);
      setTeach({ ...teachState, notes: [noteFor(r)] });
      render();
      await board.setPosition(path.fens[r + 1], { lastMove: path.moves[r], animate: true });
      if (my !== gen) return;
    }
    if (state!.done) {
      finish();
      return;
    }
    prompt();
  }

  function onMove(uci: Uci): void {
    if (phase !== 'play' || !state || state.done || busy) {
      // Not our turn to listen: put the board back.
      void board.setPosition(path.fens[shown], restoreArgs(shown));
      return;
    }
    const i = state.index;
    const res = submit(state, uci);
    state = res.state;
    if (res.result === 'hint') {
      lightsOut(uci.to);
      return;
    }
    if (res.result === 'reveal') marks.set(i, 'revealed');
    void advance(i, res, res.result === 'correct' ? 'correct' : 'reveal');
  }
  board.onMove(onMove);

  function onHint(): void {
    if (phase !== 'play' || !state || state.done || busy || state.misses > 0) return;
    state = { ...state, misses: 1, worstGrade: Math.min(state.worstGrade, 1) as Grade };
    lightsOut(null);
  }

  function onAnswer(): void {
    if (phase !== 'play' || !state || state.done || busy) return;
    const i = state.index;
    const san = expectedSan(state);
    if (!san) return;
    const res = submit({ ...state, worstGrade: 0 }, san);
    state = res.state;
    marks.set(i, 'revealed');
    void advance(i, res, 'reveal');
  }

  function finish(): void {
    gen++;
    phase = 'result';
    busy = false;
    board.setInteractive(false);
    board.setHighlight(null);
    const grade = state!.worstGrade;
    const now = ctx.now();
    let card: Card | null = null;
    let isMastered = false;
    let firstMastered = false;
    let practice = false;
    if (!target.trap) {
      const id = cardId(target.opening.id, target.lineId);
      const prev = ctx.state.cards[id];
      // Not due yet: the run is practice and the interval keeps its size (see review()).
      practice = !!prev && grade > 0 && !isDue(prev, now);
      card = review(prev ?? newCard(id, now), grade, now);
      ctx.state.cards[id] = card;
      isMastered = card.intervalDays >= MASTERED_DAYS;
      firstMastered = isMastered && (prev?.intervalDays ?? 0) < MASTERED_DAYS;
      ctx.save();
    }
    result = { grade, card, mastered: isMastered, firstMastered };
    const last = shown > 0 ? [noteFor(shown - 1)] : [];
    setTeach({
      kicker: target.trap ? 'Trap sprung' : 'Line complete',
      move: { rest: gradeWords(grade), tone: grade === 2 ? 'gold' : 'plain' },
      text: target.trap
        ? target.trap.caption
        : `${practice ? 'Not due yet, so this run was practice. ' : ''}${backIn(card!.due, now)}.`,
      notes: target.trap ? [] : last,
    });
    render();
    nextBtn.focus({ preventScroll: true });
  }

  function nextText(): string {
    if (mode === 'trap') return 'Try it again';
    if (mode === 'due') return dueTargets(ctx).length ? 'Next due line' : 'Done for tonight';
    return 'Next line';
  }

  function onNext(): void {
    if (phase !== 'result') return;
    const o = target.opening;
    if (mode === 'trap') return load(target);
    if (mode === 'due') {
      const t = dueTargets(ctx)[0];
      if (!t) return ctx.navigate('#/');
      session++;
      return load(t);
    }
    const t = lineTarget(o, pickLine(o, ctx.state.cards, ctx.now()));
    if (t) load(t);
  }

  startBtn.addEventListener('click', () => void start());
  hintBtn.addEventListener('click', onHint);
  answerBtn.addEventListener('click', onAnswer);
  nextBtn.addEventListener('click', onNext);

  load(target);
  if (webgl && ctx.state.settings.boardMode === '3d') void useBoard('3d');

  return () => {
    gen++;
    swapGen++;
    unmounted = true;
    for (const t of timers) clearTimeout(t);
    timers.clear();
    finishReveal?.();
    board.destroy();
    root.remove();
  };
}

/** The learned line that comes back first (advanced ones only if allowed). */
function soonest(ctx: AppContext): { target: DrillTarget; due: number } | null {
  let best: { target: DrillTarget; due: number } | null = null;
  for (const c of Object.values(ctx.state.cards)) {
    const [oid, lineId] = c.id.split('/');
    const o = ctx.openings.find((x) => x.id === oid);
    if (!o || (o.advanced && !ctx.state.settings.includeAdvanced)) continue;
    if (best && c.due >= best.due) continue;
    const t = lineTarget(o, lineId);
    if (t) best = { target: t, due: c.due };
  }
  return best;
}

/** Nothing due: a calm note and the next line to learn. */
function mountNothingDue(el: HTMLElement, ctx: AppContext): () => void {
  const next = nextUnlearned(ctx);
  const { root } = placeholder({
    mode: 'Drill',
    title: 'Nothing due tonight',
    note: next
      ? `Every line you have learned is resting. Ready for a new one? Next up: the ${next.opening.name}, ${next.name.toLowerCase()}.`
      : 'Every line you have learned is resting, and there is nothing new left to learn.',
  });
  root.classList.add('drill-empty');
  const soon = soonest(ctx);
  if (soon) {
    root.querySelector('.ph__note')!.after(
      h(
        'p',
        { class: 'drill-empty__soon' },
        'Next review: ',
        h('strong', {}, `${soon.target.opening.name} · ${soon.target.name}`),
        `, ${backIn(soon.due, ctx.now()).replace(/^Back /, '')}`,
      ),
    );
  }
  const actions = h(
    'div',
    { class: 'ph__actions' },
    next
      ? h('a', { class: 'btn btn--secondary', href: `#/explore/${next.opening.id}` }, 'Explore it first')
      : h('a', { class: 'btn btn--secondary', href: '#/' }, 'Back to home'),
    next
      ? h(
          'a',
          { class: 'btn btn--primary', href: `#/drill/${next.opening.id}/${next.lineId}` },
          `Learn the ${next.opening.name}`,
          h('span', { class: 'btn__arrow', 'aria-hidden': 'true' }, '→'),
        )
      : null,
  );
  root.querySelector('.ph__text')!.append(actions);
  el.append(root);
  return () => root.remove();
}
