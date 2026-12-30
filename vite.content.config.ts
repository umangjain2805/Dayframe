import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// Content scripts are built separately as single classic (IIFE) scripts: manifest and
// dynamically registered content scripts cannot be ES modules or load shared chunks.
// One build per script: `vite build -c vite.content.config.ts --mode youtube|instagram`.
export default defineConfig(({ mode }) => {
  const name = mode === 'instagram' ? 'instagram' : 'youtube';
  return {
    build: {
      outDir: 'dist',
      emptyOutDir: false,
      target: 'chrome116',
      sourcemap: false,
      lib: {
        entry: resolve(__dirname, `src/content/${name}.ts`),
        formats: ['iife'],
        name: name === 'youtube' ? 'DayframeShorts' : 'DayframeReels',
        fileName: () => `content-${name}.js`,
      },
    },
  };
});
