import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(resolve(process.cwd(), 'src/styles/tokens.css'), 'utf8');

describe('tokens.css', () => {
  it('contains the stage-0 colour', () => {
    expect(css).toContain('--color-stage-0: #0b0a0a;');
  });

  it('contains the piece motion duration', () => {
    expect(css).toContain('--motion-piece-duration: 280ms;');
  });

  it('zeroes every motion duration under reduced motion', () => {
    const durations = [...css.matchAll(/^\s*(--motion-[\w-]+-duration):/gm)].map((m) => m[1]);
    expect(durations.length).toBeGreaterThan(0);
    const block = css.slice(css.indexOf('prefers-reduced-motion: reduce'));
    for (const d of new Set(durations)) {
      expect(block).toContain(`${d}: 0ms;`);
    }
  });
});
