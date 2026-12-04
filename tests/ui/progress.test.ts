import { describe, expect, it } from 'vitest';
import { progressLabel, renderProgress, segments } from '../../src/ui/progress';

const segs = (el: HTMLElement) =>
  [...el.querySelectorAll<HTMLElement>('.progress__seg')].map((s) => [s.dataset.state, Number(s.dataset.count)]);

describe('renderProgress', () => {
  it('renders mastered, learning, due and new in that order, sized by count', () => {
    const el = renderProgress({ learned: 6, due: 2, mastered: 1, total: 9 });
    expect(segs(el)).toEqual([
      ['mastered', 1],
      ['learning', 3],
      ['due', 2],
      ['new', 3],
    ]);
    const grow = [...el.querySelectorAll<HTMLElement>('.progress__seg')].map((s) => s.style.flexGrow);
    expect(grow).toEqual(['1', '3', '2', '3']);
  });

  it('omits empty segments', () => {
    expect(segs(renderProgress({ learned: 0, due: 0, mastered: 0, total: 4 }))).toEqual([['new', 4]]);
    expect(segs(renderProgress({ learned: 4, due: 0, mastered: 4, total: 4 }))).toEqual([['mastered', 4]]);
  });

  it('counts a mastered card that is due as due, never twice', () => {
    expect(segments({ learned: 2, due: 2, mastered: 2, total: 3 })).toEqual({
      mastered: 0,
      learning: 0,
      due: 2,
      new: 1,
    });
  });

  it('has a text equivalent so colour is never the only signal', () => {
    const el = renderProgress({ learned: 3, due: 1, mastered: 0, total: 4 });
    expect(el.getAttribute('role')).toBe('img');
    expect(el.getAttribute('aria-label')).toBe('3 of 4 lines learned, 1 due, 0 mastered');
  });

  it('uses the singular for a one-line opening', () => {
    expect(progressLabel({ learned: 1, due: 0, mastered: 1, total: 1 })).toBe('1 of 1 line learned, 0 due, 1 mastered');
  });
});
