import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Needs the Firestore and Realtime Database emulators (run via `npm run test:rules`).
export default defineConfig({
  resolve: {
    alias: {
      '@karyavali/shared': fileURLToPath(
        new URL('../packages/shared/src/index.ts', import.meta.url),
      ),
    },
  },
  test: {
    include: ['test/rules/**/*.test.ts'],
    environment: 'node',
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
