import type { ScreenParams } from './context';

export type RouteName = 'home' | 'explore' | 'drill' | 'traps';

export interface Route {
  name: RouteName;
  params: ScreenParams;
}

const HOME: Route = { name: 'home', params: {} };

function decode(s: string): string | null {
  try {
    return decodeURIComponent(s);
  } catch {
    return null;
  }
}

/**
 * `#/`, `#/explore/:openingId/:lineId?`, `#/drill/:openingId?/:lineId?`, `#/traps/:openingId?/:trapId?`.
 * A drill lineId of the form `trap-<trapId>` drills that trap (the screen resolves it).
 * Anything else is home. Opening ids are not checked here: the screen handles unknown ones.
 */
export function parseRoute(hash: string): Route {
  const path = hash.replace(/^#/, '').split('?')[0];
  const raw = path.split('/').filter((s) => s !== '');
  const parts: string[] = [];
  for (const r of raw) {
    const d = decode(r);
    if (d === null || d.trim() === '') return HOME;
    parts.push(d);
  }
  const [name, a, b, ...rest] = parts;
  if (rest.length > 0) return HOME;
  switch (name) {
    case 'explore':
      return a ? { name, params: { openingId: a, lineId: b } } : HOME;
    case 'drill':
      return { name, params: { openingId: a, lineId: b } };
    case 'traps':
      return { name, params: { openingId: a, trapId: b } };
    default:
      return HOME;
  }
}

/** Calls `onRoute` now and on every hash change. Returns a stop function. */
export function startRouter(onRoute: (r: Route) => void): () => void {
  const fire = () => onRoute(parseRoute(window.location.hash));
  window.addEventListener('hashchange', fire);
  fire();
  return () => window.removeEventListener('hashchange', fire);
}
