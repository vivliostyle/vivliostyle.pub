import type { Measure, Session } from './complexity';

export interface TimingOptions {
  /** Runs before those measured, for the JIT and the caches. */
  warmup: number;
  runs: number;
}

const gc = (globalThis as { gc?: () => void }).gc;

function median(values: readonly number[]): number {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? (sorted[middle] ?? 0)
    : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

async function timeRun(session: Session): Promise<number> {
  await session.prepare?.();
  // Garbage from preparing is collected before, not during, the run, where
  // the process runs with --expose-gc.
  gc?.();
  const start = performance.now();
  await session.run();
  return performance.now() - start;
}

/**
 * The median time of a run in microseconds, a unit small enough that no run
 * takes less than one.
 */
export function measureTime(options: TimingOptions): Measure {
  return async (session) => {
    for (let i = 0; i < options.warmup; i++) {
      await timeRun(session);
    }
    const times: number[] = [];
    for (let i = 0; i < options.runs; i++) {
      times.push(await timeRun(session));
    }
    return { time: median(times) * 1000 };
  };
}

/**
 * A clock for tinybench's `now` that stands still while `untimed` work runs,
 * since a benchmark of Vitest has no hook to prepare each iteration.
 */
export function pausableClock() {
  let paused = 0;
  return {
    now: () => performance.now() - paused,
    async untimed(fn: () => void | Promise<void>): Promise<void> {
      const start = performance.now();
      try {
        await fn();
      } finally {
        paused += performance.now() - start;
      }
    },
  };
}
