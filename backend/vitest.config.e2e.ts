import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    // Booting the whole app can take a while on a busy machine or CI runner.
    hookTimeout: 60_000,
  },
});
