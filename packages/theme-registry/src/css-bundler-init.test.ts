import { expect, it, vi } from 'vitest';

import { bundleCss } from './css-bundler';

// The build for Node is ready as soon as it is imported, unlike the browser's
vi.mock('lightningcss-wasm', () => {
  let ready = false;
  let initialization: Promise<void> | undefined;
  return {
    default: () => {
      initialization ??= new Promise<void>((resolve) =>
        setTimeout(resolve),
      ).then(() => {
        ready = true;
      });
      return initialization;
    },
    bundleAsync: async () => {
      if (!ready) {
        throw new Error('not initialized');
      }
      return { code: new Uint8Array() };
    },
  };
});

it('waits for the initialization another call has started', async () => {
  await expect(
    Promise.all([bundleCss('.a{}'), bundleCss('.b{}')]),
  ).resolves.toHaveLength(2);
});
