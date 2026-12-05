import react from '@vitejs/plugin-react-swc';
import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

// Apart from `vitest.config.ts`, as these run in a browser instead of Node,
// one file at a time, and take minutes.
export default defineConfig({
  plugins: [react()],
  test: {
    name: 'perf',
    include: ['tests/perf/**/*.test.ts'],
    fileParallelism: false,
    retry: 2,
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
