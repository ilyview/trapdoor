import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  build: {
    // Only the app ships. Dev-only pages such as board-demo.html are served by `vite dev` alone.
    rollupOptions: { input: resolve(__dirname, 'index.html') },
  },
  test: {
    environment: 'happy-dom',
    include: ['tests/**/*.test.ts'],
  },
});
