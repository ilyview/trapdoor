import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  build: {
    // Only the app ships. Dev-only pages such as board-demo.html are served by `vite dev` alone.
    rollupOptions: { input: resolve(__dirname, 'index.html') },
    // three.js (~750 kB, ~190 kB gzipped) is one chunk loaded only when the 3D board is
    // chosen (tests/build/chunks.test.ts keeps it out of the first load).
    chunkSizeWarningLimit: 800,
  },
  test: {
    environment: 'happy-dom',
    include: ['tests/**/*.test.ts'],
  },
});
