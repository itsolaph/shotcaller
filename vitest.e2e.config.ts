import { defineConfig } from 'vitest/config';

// Browser e2e specs. Run through `npm run test:e2e`, which builds, starts `vite preview`
// and passes its URL in E2E_BASE.
export default defineConfig({
  test: {
    include: ['tests/e2e/**/*.spec.ts'],
    environment: 'node',
    testTimeout: 240_000,
    hookTimeout: 60_000,
    fileParallelism: false,
  },
});
