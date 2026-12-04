import './progress.css';

export interface ProgressCounts {
  learned: number;
  due: number;
  mastered: number;
  total: number;
}

export type SrsState = 'mastered' | 'learning' | 'due' | 'new';

/**
 * Split the counts into four disjoint segments. A due card counts as due even if it
 * was mastered before, so mastered = mastered cards that are not due right now.
 */
export function segments(p: ProgressCounts): Record<SrsState, number> {
  const total = Math.max(0, p.total);
  const learned = Math.min(Math.max(0, p.learned), total);
  const due = Math.min(Math.max(0, p.due), learned);
  const mastered = Math.min(Math.max(0, p.mastered), learned - due);
  return { mastered, learning: learned - due - mastered, due, new: total - learned };
}

export function progressLabel(p: ProgressCounts): string {
  const noun = p.total === 1 ? 'line' : 'lines';
  return `${p.learned} of ${p.total} ${noun} learned, ${p.due} due, ${p.mastered} mastered`;
}

const ORDER: SrsState[] = ['mastered', 'learning', 'due', 'new'];

/** A thin segmented bar (mastered, learning, due, new) with a text equivalent. */
export function renderProgress(p: ProgressCounts): HTMLElement {
  const bar = document.createElement('div');
  bar.className = 'progress';
  bar.setAttribute('role', 'img');
  bar.setAttribute('aria-label', progressLabel(p));
  const seg = segments(p);
  for (const state of ORDER) {
    if (seg[state] <= 0) continue;
    const s = document.createElement('span');
    s.className = `progress__seg progress__seg--${state}`;
    s.dataset.state = state;
    s.dataset.count = String(seg[state]);
    s.style.flexGrow = String(seg[state]);
    bar.append(s);
  }
  return bar;
}
