import { describe, expect, it } from 'vitest';
import { squareAt, squareXY } from '../../src/board/geometry';

const rect = { left: 100, top: 50, width: 400, height: 400 };

describe('squareXY', () => {
  it('white: a8 is top-left, h1 bottom-right', () => {
    expect(squareXY('a8', 'white')).toEqual({ x: 0, y: 0 });
    expect(squareXY('h1', 'white')).toEqual({ x: 7, y: 7 });
    expect(squareXY('e4', 'white')).toEqual({ x: 4, y: 4 });
  });
  it('black: a1 is top-right, h8 bottom-left', () => {
    expect(squareXY('a1', 'black')).toEqual({ x: 7, y: 0 });
    expect(squareXY('h8', 'black')).toEqual({ x: 0, y: 7 });
  });
});

describe('squareAt', () => {
  it('maps pointer coordinates to squares (white)', () => {
    expect(squareAt(101, 51, rect, 'white')).toBe('a8');
    expect(squareAt(499, 449, rect, 'white')).toBe('h1');
    expect(squareAt(100 + 4.5 * 50, 50 + 4.5 * 50, rect, 'white')).toBe('e4');
  });
  it('maps pointer coordinates to squares (black)', () => {
    expect(squareAt(499, 51, rect, 'black')).toBe('a1');
    expect(squareAt(101, 449, rect, 'black')).toBe('h8');
  });
  it('returns null outside the board', () => {
    expect(squareAt(99, 60, rect, 'white')).toBeNull();
    expect(squareAt(200, 451, rect, 'white')).toBeNull();
    expect(squareAt(200, 200, { ...rect, width: 0, height: 0 }, 'white')).toBeNull();
  });
});
