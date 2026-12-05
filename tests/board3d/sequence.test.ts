import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Beat, BoardView, CameraApi } from '../../src/board/types';
import { playSequence } from '../../src/board3d/sequence';
import { walk } from '../../src/screens/explore';

const PATH = walk(['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6', 'Qxf7#'].map((san) => ({ san, idea: '' })));

type Call = [string, ...unknown[]];

function fakeView(moveMs = 0, camMs = 0) {
  const calls: Call[] = [];
  const at = () => Date.now();
  const delay = (ms: number) => (ms ? new Promise<void>((r) => setTimeout(r, ms)) : Promise.resolve());
  const camera: CameraApi = {
    goTo(p, ms) {
      calls.push(['goTo', p, ms, at()]);
      return delay(camMs);
    },
  };
  const view: BoardView & { camera: CameraApi } = {
    camera,
    setPosition(fen, opts) {
      calls.push(['setPosition', fen, opts, at()]);
      return delay(opts?.animate ? moveMs : 0);
    },
    setArrows: () => {},
    setHighlight: () => {},
    setOrientation: () => {},
    setInteractive: () => {},
    onMove: () => {},
    destroy: () => {},
  };
  return { view, calls };
}

beforeEach(() => {
  vi.useFakeTimers({ now: 0 });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('playSequence', () => {
  it('walks the beats in order: camera and move together, then the hold', async () => {
    const { view, calls } = fakeView(250, 700);
    const beats: Beat[] = [
      { ply: -1, camera: 'overview', holdMs: 100 },
      { ply: 0, holdMs: 200 },
      { ply: 1, camera: 'follow', holdMs: 300 },
      { ply: 6, camera: 'punchline', holdMs: 1000, caption: 'Mate.' },
    ];
    const seen: number[] = [];
    const done = playSequence(view, beats, PATH, { reducedMotion: false, onBeat: (_, i) => seen.push(i) });
    await vi.runAllTimersAsync();
    await done;

    expect(seen).toEqual([0, 1, 2, 3]);
    const positions = calls.filter((c) => c[0] === 'setPosition');
    expect(positions.map((c) => c[1])).toEqual([PATH.fens[0], PATH.fens[1], PATH.fens[2], PATH.fens[7]]);
    expect(positions.map((c) => (c[2] as { lastMove?: unknown }).lastMove)).toEqual([undefined, PATH.moves[0], PATH.moves[1], PATH.moves[6]]);
    expect(positions.every((c) => (c[2] as { animate: boolean }).animate)).toBe(true);
    const cams = calls.filter((c) => c[0] === 'goTo');
    expect(cams.map((c) => c[1])).toEqual(['overview', 'follow', 'punchline']);

    // Times: beat 0 starts at 0 (camera 700 ms) + hold 100 → beat 1 at 800; move 250 + hold 200 → beat 2 at 1250;
    // camera 700 + hold 300 → beat 3 at 2250.
    expect(positions.map((c) => c[3])).toEqual([0, 800, 1250, 2250]);
    // The camera starts with its beat's move, not after it.
    expect(cams.map((c) => c[3])).toEqual([0, 1250, 2250]);
    // The punchline camera move takes longer.
    expect(cams[2][2]).toBeGreaterThan(cams[1][2] as number);
  });

  it('with reduced motion: positions instantly, no camera, only the beats’ own holds', async () => {
    const { view, calls } = fakeView(250, 700);
    const beats: Beat[] = [
      { ply: 0, camera: 'overview', holdMs: 0 },
      { ply: 1, camera: 'follow', holdMs: 0 },
      { ply: 2, camera: 'punchline', holdMs: 500 },
      { ply: 3, holdMs: 0 },
    ];
    const done = playSequence(view, beats, PATH, { reducedMotion: true });
    await vi.runAllTimersAsync();
    await done;
    expect(calls.some((c) => c[0] === 'goTo')).toBe(false);
    const positions = calls.filter((c) => c[0] === 'setPosition');
    expect(positions.every((c) => (c[2] as { animate: boolean }).animate === false)).toBe(true);
    expect(positions.map((c) => c[3])).toEqual([0, 0, 0, 500]);
  });

  it('stops between beats when aborted', async () => {
    const { view, calls } = fakeView();
    const ctrl = new AbortController();
    const beats: Beat[] = [
      { ply: 0, holdMs: 1000 },
      { ply: 1, holdMs: 1000 },
    ];
    const done = playSequence(view, beats, PATH, { reducedMotion: true, signal: ctrl.signal });
    await vi.advanceTimersByTimeAsync(10);
    ctrl.abort();
    await vi.runAllTimersAsync();
    await done;
    expect(calls.filter((c) => c[0] === 'setPosition')).toHaveLength(1);
  });

  it('clamps plies outside the line', async () => {
    const { view, calls } = fakeView();
    const done = playSequence(view, [{ ply: 99, holdMs: 0 }, { ply: -5, holdMs: 0 }], PATH, { reducedMotion: true });
    await vi.runAllTimersAsync();
    await done;
    expect(calls.map((c) => c[1])).toEqual([PATH.fens[PATH.fens.length - 1], PATH.fens[0]]);
  });
});
