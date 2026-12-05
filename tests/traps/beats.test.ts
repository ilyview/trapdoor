import { describe, expect, it } from 'vitest';
import { ALL_OPENINGS } from '../../src/data/openings';
import { albin } from '../../src/data/openings/albin';
import { beatsFor, beatsMs } from '../../src/traps/beats';

const lasker = albin.traps.find((t) => t.id === 'lasker')!;
const allTraps = ALL_OPENINGS.flatMap((o) => o.traps.map((t) => ({ o, t })));

describe('beatsFor', () => {
  it('ends on punchlinePly with the punchline camera', () => {
    const beats = beatsFor(lasker);
    const last = beats[beats.length - 1];
    expect(last.ply).toBe(lasker.punchlinePly);
    expect(last.camera).toBe('punchline');
    expect(last.caption).toBe(lasker.caption);
  });

  it('runs 12 seconds or less in total', () => {
    expect(beatsMs(beatsFor(lasker))).toBeLessThanOrEqual(12_000);
    expect(beatsFor(lasker).reduce((s, b) => s + b.holdMs, 0)).toBeLessThanOrEqual(12_000);
  });

  it('with reduced motion holds nothing and never moves the camera', () => {
    const beats = beatsFor(lasker, { reducedMotion: true });
    expect(beats.length).toBeGreaterThan(0);
    for (const b of beats) {
      expect(b.holdMs).toBe(0);
      expect(b.camera).toBeUndefined();
    }
    expect(beats[beats.length - 1].ply).toBe(lasker.punchlinePly);
  });

  it('opens on the start position, plays fast, then slows down under the follow camera', () => {
    const beats = beatsFor(lasker);
    expect(beats[0]).toMatchObject({ ply: -1, camera: 'overview' });
    const p = lasker.punchlinePly;
    expect(beats.slice(-3).map((b) => b.ply)).toEqual([p - 2, p - 1, p]);
    expect(beats.slice(-3, -1).every((b) => b.camera === 'follow')).toBe(true);
    const lead = beats.slice(1, -3);
    expect(lead.length).toBeGreaterThan(0);
    for (const b of lead) {
      expect(b.camera).toBeUndefined();
      expect(b.holdMs).toBeLessThan(beats[beats.length - 2].holdMs);
    }
    expect(beats[beats.length - 1].holdMs).toBeGreaterThan(Math.max(...beats.slice(0, -1).map((b) => b.holdMs)));
  });

  it.each(allTraps.map(({ o, t }) => [`${o.id}/${t.id}`, t] as const))('%s: non-empty, increasing, ends on the punchline, ≤ 12 s', (_, t) => {
    for (const reducedMotion of [false, true]) {
      const beats = beatsFor(t, { reducedMotion });
      expect(beats.length).toBeGreaterThan(0);
      for (let i = 1; i < beats.length; i++) expect(beats[i].ply).toBeGreaterThan(beats[i - 1].ply);
      expect(beats[beats.length - 1].ply).toBe(t.punchlinePly);
      expect(beats[0].ply).toBeGreaterThanOrEqual(-1);
    }
    const beats = beatsFor(t);
    expect(beats[beats.length - 1].camera).toBe('punchline');
    expect(beatsMs(beats)).toBeLessThanOrEqual(12_000);
  });

  it('covers every trap in the data', () => {
    expect(allTraps.length).toBe(ALL_OPENINGS.reduce((n, o) => n + o.traps.length, 0));
    expect(allTraps.length).toBeGreaterThan(0);
  });
});
