import react from '@vitejs/plugin-react-swc';
import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

// Apart from `vitest.config.ts`, so that `pnpm test` does not run it: it
// takes minutes, and its timing is distorted by tests running side by side.
export default defineConfig({
  plugins: [react()],
  test: {
    name: 'perf',
    include: ['tests/perf/**/*.test.ts'],
    fileParallelism: false,
    browser: {
      enabled: true,
      headless: true,
      provider: playwright({
        launchOptions: {
          args: ['--js-flags=--expose-gc'],
        },
      }),
      instances: [{ browser: 'chromium' }],
      viewport: { width: 1280, height: 800 },
      screenshotFailures: false,
    },
  },
});
