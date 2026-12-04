import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { whenIdle } from './idle';

describe('whenIdle', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const stubIdleCallbacks = () => {
    const callbacks = new Map<number, IdleRequestCallback>();
    let next = 0;
    vi.stubGlobal(
      'requestIdleCallback',
      vi.fn((callback: IdleRequestCallback) => {
        callbacks.set(++next, callback);
        return next;
      }),
    );
    vi.stubGlobal(
      'cancelIdleCallback',
      vi.fn((handle: number) => callbacks.delete(handle)),
    );
    return {
      idle() {
        const pending = [...callbacks.values()];
        callbacks.clear();
        for (const callback of pending) {
          callback({ didTimeout: false, timeRemaining: () => 50 });
        }
      },
    };
  };

  it('runs once the browser is idle, with the latest arguments', () => {
    const browser = stubIdleCallbacks();
    const fn = vi.fn();
    const task = whenIdle(fn, { timeout: 1000 });
    task(1);
    task(2);
    expect(fn).not.toHaveBeenCalled();
    expect(requestIdleCallback).toHaveBeenCalledTimes(1);
    expect(requestIdleCallback).toHaveBeenCalledWith(expect.any(Function), {
      timeout: 1000,
    });
    browser.idle();
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith(2);
  });

  it('runs again for a request after a run', () => {
    const browser = stubIdleCallbacks();
    const fn = vi.fn();
    const task = whenIdle(fn, { timeout: 1000 });
    task(1);
    browser.idle();
    task(2);
    browser.idle();
    expect(fn.mock.calls).toEqual([[1], [2]]);
  });

  it('does not run once cancelled', () => {
    const browser = stubIdleCallbacks();
    const fn = vi.fn();
    const task = whenIdle(fn, { timeout: 1000 });
    task(1);
    task.cancel();
    browser.idle();
    expect(fn).not.toHaveBeenCalled();
  });

  it('runs on the next turn without idle callbacks', () => {
    vi.stubGlobal('requestIdleCallback', undefined);
    const fn = vi.fn();
    const task = whenIdle(fn, { timeout: 1000 });
    task(1);
    expect(fn).not.toHaveBeenCalled();
    vi.advanceTimersByTime(0);
    expect(fn).toHaveBeenCalledWith(1);
  });
});
