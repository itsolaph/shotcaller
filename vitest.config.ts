import { defineConfig } from 'vitest/config';

// Unit tests only. The e2e specs live in tests/e2e and run through vitest.e2e.config.ts.
export default defineConfig({
  test: {
    include: ['tests/engine/**/*.test.ts'],
    environment: 'node',
    // The 10,000-seed sweep takes a few seconds.
    testTimeout: 60_000,
  },
});
