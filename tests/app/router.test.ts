import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseRoute, startRouter } from '../../src/app/router';

describe('parseRoute', () => {
  it('treats empty, bare and root hashes as home', () => {
    for (const h of ['', '#', '#/', '/']) expect(parseRoute(h)).toEqual({ name: 'home', params: {} });
  });

  it('parses explore with and without a line', () => {
    expect(parseRoute('#/explore/italian')).toEqual({
      name: 'explore',
      params: { openingId: 'italian', lineId: undefined },
    });
    expect(parseRoute('#/explore/italian/two-knights')).toEqual({
      name: 'explore',
      params: { openingId: 'italian', lineId: 'two-knights' },
    });
  });

  it('sends explore without an opening home', () => {
    expect(parseRoute('#/explore').name).toBe('home');
  });

  it('parses drill with and without an opening and a line', () => {
    expect(parseRoute('#/drill')).toStrictEqual({ name: 'drill', params: { openingId: undefined, lineId: undefined } });
    expect(parseRoute('#/drill/latvian')).toStrictEqual({ name: 'drill', params: { openingId: 'latvian', lineId: undefined } });
    expect(parseRoute('#/drill/italian/two-knights')).toStrictEqual({
      name: 'drill',
      params: { openingId: 'italian', lineId: 'two-knights' },
    });
  });

  it('passes a trap lineId through to the drill', () => {
    expect(parseRoute('#/drill/albin/trap-lasker')).toStrictEqual({
      name: 'drill',
      params: { openingId: 'albin', lineId: 'trap-lasker' },
    });
  });

  it('parses traps with zero, one or two params', () => {
    expect(parseRoute('#/traps')).toEqual({ name: 'traps', params: { openingId: undefined, trapId: undefined } });
    expect(parseRoute('#/traps/albin')).toEqual({ name: 'traps', params: { openingId: 'albin', trapId: undefined } });
    expect(parseRoute('#/traps/albin/lasker')).toEqual({
      name: 'traps',
      params: { openingId: 'albin', trapId: 'lasker' },
    });
  });

  it('passes unknown opening ids through', () => {
    expect(parseRoute('#/explore/not-an-opening').params.openingId).toBe('not-an-opening');
  });

  it('tolerates a trailing slash and decodes segments', () => {
    expect(parseRoute('#/drill/caro-kann/').params.openingId).toBe('caro-kann');
    expect(parseRoute('#/explore/a%20b').params.openingId).toBe('a b');
  });

  it('sends garbage home', () => {
    for (const h of ['#/nope', '#/explore/italian/main/extra', '#/drill/a/b/c', '#/%E0%A4%A', '#/traps/%20', '#!?x=1']) {
      expect(parseRoute(h)).toEqual({ name: 'home', params: {} });
    }
  });
});

describe('startRouter', () => {
  afterEach(() => {
    window.location.hash = '';
  });

  it('fires immediately and on hashchange, and stops', () => {
    window.location.hash = '#/drill';
    const seen: string[] = [];
    const stop = startRouter((r) => seen.push(r.name));
    expect(seen).toEqual(['drill']);
    window.location.hash = '#/traps';
    window.dispatchEvent(new Event('hashchange'));
    expect(seen.at(-1)).toBe('traps');
    stop();
    const n = seen.length;
    window.dispatchEvent(new Event('hashchange'));
    expect(seen.length).toBe(n);
    vi.restoreAllMocks();
  });
});
