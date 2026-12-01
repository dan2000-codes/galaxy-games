import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { fileURLToPath } from 'node:url';

/**
 * Two static builds, no server required:
 *   npm run build      → dist/index.html   ONE self-contained file (code, styles, fonts inlined).
 *                                          Open it straight from disk (file://) – no CORS issues,
 *                                          because there are no separate script files to load.
 *   npm run build:web  → dist-web/         classic multi-file build for a static web host
 *                                          (GitHub Pages, Netlify, S3…). Must be served over http(s).
 */
export default defineConfig(({ mode }) => {
  const web = mode === 'web';
  return {
    base: './',
    plugins: [react(), ...(web ? [] : [viteSingleFile()])],
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
    build: {
      outDir: web ? 'dist-web' : 'dist',
      // three.js + the scene is one big chunk by nature; don't warn about it.
      chunkSizeWarningLimit: 2000,
      // Inline every asset (fonts, icon) into the single file.
      assetsInlineLimit: web ? 4096 : 100_000_000,
    },
  };
});
