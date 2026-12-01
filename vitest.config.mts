import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: {
    include: ['src/**/*.test.ts'],
    // Use R3F's ES module build (as the browser bundle does), so it shares one copy of three.
    server: { deps: { inline: ['@react-three/fiber'] } },
  },
});
