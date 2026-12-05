export interface IdleTask<A extends unknown[]> {
  (...args: A): void;
  cancel(): void;
}

/**
 * Runs `fn` once the browser is idle, between handling input and rendering,
 * or `timeout` ms after the request at the latest. Requests made before it
 * runs fold into that one run, with the latest arguments.
 */
export function whenIdle<A extends unknown[]>(
  fn: (...args: A) => void,
  { timeout }: { timeout: number },
): IdleTask<A> {
  let cancelPending: (() => void) | null = null;
  let latest: A | null = null;

  const run = () => {
    cancelPending = null;
    const args = latest;
    latest = null;
    if (args) {
      fn(...args);
    }
  };

  const request = (...args: A) => {
    latest = args;
    if (cancelPending) {
      return;
    }
    // Safari has no idle callbacks.
    if (typeof requestIdleCallback === 'function') {
      const handle = requestIdleCallback(run, { timeout });
      cancelPending = () => cancelIdleCallback(handle);
    } else {
      const handle = setTimeout(run, 0);
      cancelPending = () => clearTimeout(handle);
    }
  };
  request.cancel = () => {
    cancelPending?.();
    cancelPending = null;
    latest = null;
  };
  return request;
}
