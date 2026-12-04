/// <reference types="vitest/config" />

import { defineConfig } from 'vite';

// Apart from `vite.config.ts`, so that `pnpm test` does not run it: timing
// is distorted by coverage and by test files running side by side.
export default defineConfig({
  test: {
    name: 'perf',
    include: ['tests/perf/**/*.test.ts'],
    benchmark: { include: ['tests/perf/**/*.bench.ts'] },
    coverage: { enabled: false },
    fileParallelism: false,
    execArgv: ['--expose-gc'],
    retry: 2,
  },
});
