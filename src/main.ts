import '@fontsource/geist-sans/400.css';
import '@fontsource/geist-sans/500.css';
import '@fontsource/geist-sans/600.css';
import '@fontsource/geist-sans/700.css';
import '@fontsource/geist-mono/400.css';
import '@fontsource/geist-mono/500.css';
import '@fontsource/geist-mono/600.css';
import './styles/tokens.css';
import './styles/base.css';
import type { AppContext } from './app/context';
import { registerServiceWorker } from './app/pwa';
import { startRouter } from './app/router';
import { createShell } from './app/shell';
import { ALL_OPENINGS } from './data/openings';
import * as drill from './screens/drill';
import * as explore from './screens/explore';
import * as home from './screens/home';
import * as traps from './screens/traps';
import { createStore } from './srs/store';

/** localStorage can throw on access (blocked cookies, some private modes). */
function storage(): Storage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

const app = document.querySelector<HTMLElement>('#app');
if (app) {
  const store = createStore(storage());
  const ctx: AppContext = {
    store,
    openings: ALL_OPENINGS,
    state: store.load(),
    save() {
      store.save(ctx.state);
      shell.refresh();
    },
    navigate(hash: string) {
      window.location.hash = hash;
    },
    now: () => Date.now(),
  };
  const shell = createShell(app, ctx, {
    home: home.mount,
    explore: explore.mount,
    drill: drill.mount,
    traps: traps.mount,
  });
  startRouter((r) => shell.show(r));
  registerServiceWorker();
}
