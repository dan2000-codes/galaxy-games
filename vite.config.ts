import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { fileURLToPath } from 'node:url';

/**
 * Two static builds, no server required:
 *   npm run build         → docs/        multi-file build for a static web host (GitHub Pages serves
 *                                        docs/). The library page is a small chunk; each game is its
 *                                        own chunk, downloaded only when that game is opened.
 *                                        Must be served over http(s). `npm run preview` serves it.
 *   npm run build:single  → dist-single/index.html  ONE self-contained file (code, styles, fonts,
 *                                        previews inlined). Open it straight from disk (file://):
 *                                        no CORS issues, because there are no script files to load.
 *                                        Bigger up front, since every game is inside it.
 */
export default defineConfig(({ mode }) => {
  const single = mode === 'single';
  return {
    base: './',
    plugins: [react(), ...(single ? [viteSingleFile()] : [])],
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
    // Games are lazy-loaded, so in dev Vite would only discover their dependencies (three, zustand…)
    // on first open, re-bundle mid-session and end up with two copies of React. Scan them up front.
    optimizeDeps: { entries: ['index.html', 'src/games/*/index.ts'] },
    build: {
      outDir: single ? 'dist-single' : 'docs',
      emptyOutDir: true,
      // three.js + a game scene is one big chunk by nature; don't warn about it.
      chunkSizeWarningLimit: 2000,
      // Single file: inline every asset. Web: keep previews and fonts as separate cacheable files.
      assetsInlineLimit: single ? 100_000_000 : 4096,
    },
  };
});
