import { describe, expect, it } from 'vitest';
import { createStore, defaultState } from '../../src/srs/store';
import { newCard } from '../../src/srs/schedule';

function fakeStorage(initial: Record<string, string> = {}): Storage {
  const m = new Map(Object.entries(initial));
  return {
    get length() { return m.size; },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, v),
  };
}

const KEY = 'trapdoor:v1';

describe('store.load', () => {
  it('returns defaults without a notice when nothing is saved', () => {
    const s = createStore(fakeStorage()).load();
    expect(s).toEqual(defaultState());
    expect(s.notice).toBeUndefined();
    expect(s.settings).toEqual({ boardMode: '2d', includeAdvanced: false });
  });

  it('resets with a notice on corrupt JSON', () => {
    const s = createStore(fakeStorage({ [KEY]: '{nope' })).load();
    expect(s.cards).toEqual({});
    expect(s.notice).toBeTruthy();
  });

  it('resets with a notice on version 0', () => {
    const s = createStore(fakeStorage({ [KEY]: JSON.stringify({ version: 0, cards: {}, settings: {} }) })).load();
    expect(s.version).toBe(1);
    expect(s.notice).toBeTruthy();
  });

  it('resets with a notice on wrong shape', () => {
    const s = createStore(fakeStorage({ [KEY]: JSON.stringify({ version: 1, cards: 5 }) })).load();
    expect(s.notice).toBeTruthy();
    expect(s.cards).toEqual({});
  });

  it('returns defaults with a notice when storage is missing', () => {
    const s = createStore(undefined).load();
    expect(s).toMatchObject({ version: 1, cards: {} });
    expect(s.notice).toBeTruthy();
  });

  it('returns defaults with a notice when storage throws', () => {
    const bad = { getItem() { throw new Error('denied'); } } as unknown as Storage;
    expect(createStore(bad).load().notice).toBeTruthy();
  });
});

describe('store.save', () => {
  it('round-trips state', () => {
    const st = fakeStorage();
    const store = createStore(st);
    const s = defaultState();
    s.cards['a/b'] = newCard('a/b', 1);
    s.settings.boardMode = '3d';
    store.save(s);
    expect(store.load()).toEqual(s);
  });

  it('does not persist the notice', () => {
    const st = fakeStorage();
    createStore(st).save({ ...defaultState(), notice: 'hello' });
    expect(st.getItem(KEY)).not.toContain('notice');
    expect(createStore(st).load().notice).toBeUndefined();
  });

  it('swallows storage errors', () => {
    const bad = { setItem() { throw new Error('quota'); } } as unknown as Storage;
    expect(() => createStore(bad).save(defaultState())).not.toThrow();
    expect(() => createStore(undefined).save(defaultState())).not.toThrow();
  });
});
