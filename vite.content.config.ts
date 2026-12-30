import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// The YouTube content script is built separately as a single classic (IIFE) script:
// manifest content scripts cannot be ES modules or load shared chunks.
export default defineConfig({
  build: {
    outDir: 'dist',
    emptyOutDir: false,
    target: 'chrome110',
    sourcemap: false,
    lib: {
      entry: resolve(__dirname, 'src/content/youtube.ts'),
      formats: ['iife'],
      name: 'DayframeShorts',
      fileName: () => 'content-youtube.js',
    },
  },
});
