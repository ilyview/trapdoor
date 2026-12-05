import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';
import { VitePWA } from 'vite-plugin-pwa';

// Manifest JSON cannot read CSS variables, so these are the resolved values of tokens in
// src/styles/tokens.css: the near-black stage, --color-stage-0.
const STAGE_0 = '#0b0a0a';

export default defineConfig({
  // Relative base works on GitHub Pages under any repo name (the router is hash-based).
  base: './',
  build: {
    // Only the app ships. Dev-only pages such as board-demo.html are served by `vite dev` alone.
    rollupOptions: { input: resolve(__dirname, 'index.html') },
    // three.js (~750 kB, ~190 kB gzipped) is one chunk loaded only when the 3D board is
    // chosen (tests/build/chunks.test.ts keeps it out of the first load).
    chunkSizeWarningLimit: 800,
  },
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false, // registered from src/app/pwa.ts via virtual:pwa-register,
      // The manifest lives here (not public/) so it is emitted and linked in one place.
      manifest: {
        name: 'Trapdoor',
        short_name: 'Trapdoor',
        description: 'Learn aggressive chess openings and the traps that win games.',
        display: 'standalone',
        orientation: 'portrait-primary',
        background_color: STAGE_0,
        theme_color: STAGE_0,
        start_url: './',
        scope: './',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{html,js,css,woff,woff2,svg,png,glb,webmanifest}'],
        // Not part of the offline app: the share image and the printable cheat sheets
        // (11 PDFs, fetched only when someone opens one).
        globIgnores: ['**/node_modules/**', 'og.png', 'print/**'],
        // The lazy three.js chunk is ~750 kB; precache it so the 3D board works offline.
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        // Explicit: the plugin only implies these for injectRegister 'auto'.
        skipWaiting: true,
        clientsClaim: true,
        navigateFallback: 'index.html',
        // Opening a cheat sheet is a navigation too: let it reach the network, not the app shell.
        navigateFallbackDenylist: [/\/print\//, /\.pdf$/],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  test: {
    environment: 'happy-dom',
    include: ['tests/**/*.test.ts'],
  },
});
