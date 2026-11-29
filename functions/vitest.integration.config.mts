import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Needs auth, firestore and functions emulators (run via `npm run test:integration`).
export default defineConfig({
  resolve: {
    alias: {
      '@karyavali/shared': fileURLToPath(
        new URL('../packages/shared/src/index.ts', import.meta.url),
      ),
    },
  },
  test: {
    include: ['test/integration/**/*.test.ts'],
    environment: 'node',
    fileParallelism: false,
    testTimeout: 120_000,
    hookTimeout: 180_000,
  },
});
