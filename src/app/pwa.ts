import { registerSW } from 'virtual:pwa-register';

/**
 * Register the service worker. When a new build activates under an open tab (skipWaiting +
 * clientsClaim), the old precache is gone and this tab still runs old JS. We reload, but
 * not mid-session: the reload waits for the next navigation (hashchange), so a drill or
 * trap sequence in progress is never thrown away. lazy3d.ts reloads once as a backstop if
 * the 3D chunk 404s before that.
 */
export function registerServiceWorker(): void {
  registerSW({
    immediate: true,
    onNeedReload() {
      window.addEventListener('hashchange', () => window.location.reload(), { once: true });
    },
  });
}
