import type { Measure, Session } from '@v/tiptap-extensions/testing/complexity';

/**
 * What the browser shows of a run, each summed over the run so that it grows
 * with the size of the edit as the work does.
 */
export const BROWSER_METRICS = {
  /**
   * The main thread's time on each key press and paste: from the event until
   * the task that handles it is done, and the frame that shows it from its
   * animation frame callbacks on. The wait for that frame is left out, as it
   * depends on when in a frame the input comes. A run without input is
   * measured from its start to the end of the next frame. In microseconds.
   */
  nextPaint: { unit: 'µs', fitted: true },
  /**
   * The duration Event Timing gives each interaction of the run, from the
   * key press to the next paint. It reports none shorter than 16 ms, so
   * such an interaction counts as 16 ms, and the metric grows only once
   * interactions take longer than a frame. In milliseconds.
   */
  eventTiming: { unit: 'ms', fitted: true },
  /**
   * The longest time the main thread did not get to a task posted every few
   * milliseconds: the longest task or frame of the run, at any length. Only
   * for runs without key presses, since after input the browser holds such
   * tasks back until the next frame. In microseconds.
   */
  longestTask: { unit: 'µs', fitted: true },
  /**
   * The total duration of the tasks of 50 ms or more that the Long Tasks API
   * reports. Most sizes have none, so no slope is fitted to it. In
   * milliseconds.
   */
  longTasks: { unit: 'ms', fitted: false },
} as const;

export type BrowserMetric = keyof typeof BROWSER_METRICS;

const EVENT_TIMING_THRESHOLD = 16;

const gc = (globalThis as { gc?: () => void }).gc;

function median(values: readonly number[]): number {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? (sorted[middle] ?? 0)
    : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

/** Resolves once the frame after this one has been rendered. */
export function afterNextPaint(): Promise<number> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => {
      const channel = new MessageChannel();
      channel.port1.onmessage = () => {
        channel.port1.close();
        resolve(performance.now());
      };
      channel.port2.postMessage(null);
    });
  });
}

// A paste comes in a task of its own after the key press.
const INPUT_EVENTS = ['keydown', 'paste'] as const;

// The events the browser dispatches in the task that handles a key press,
// pasting included. A listener on the window runs after the editor's, so a
// microtask it queues runs after everything they started.
const HANDLING_EVENTS = [
  'keydown',
  'keypress',
  'beforeinput',
  'input',
  'paste',
] as const;

/** Records what the browser does from `start` until `stop`. */
function record() {
  const startedAt = performance.now();
  let handledAt = 0;
  const onHandling = () => {
    queueMicrotask(() => {
      handledAt = performance.now();
    });
  };
  for (const type of HANDLING_EVENTS) {
    window.addEventListener(type, onHandling);
  }
  const inputPaints: Promise<number>[] = [];
  let presses = 0;
  const onInput = (event: Event) => {
    if (!event.isTrusted) {
      return;
    }
    if (event.type === 'keydown') {
      presses++;
    }
    const pressedAt = event.timeStamp;
    inputPaints.push(
      new Promise((resolve) => {
        requestAnimationFrame(() => {
          const frameAt = performance.now();
          const handled = handledAt;
          const painted = new MessageChannel();
          painted.port1.onmessage = () => {
            painted.port1.close();
            resolve(
              Math.max(0, handled - pressedAt) + (performance.now() - frameAt),
            );
          };
          painted.port2.postMessage(null);
        });
      }),
    );
  };
  for (const type of INPUT_EVENTS) {
    window.addEventListener(type, onInput, { capture: true });
  }

  let longestGap = 0;
  let last = startedAt;
  let beating = true;
  const beat = () => {
    const now = performance.now();
    longestGap = Math.max(longestGap, now - last);
    last = now;
    if (beating) {
      setTimeout(beat, 0);
    }
  };
  setTimeout(beat, 0);

  const events: PerformanceEventTiming[] = [];
  const eventObserver = new PerformanceObserver((list) => {
    events.push(...(list.getEntries() as PerformanceEventTiming[]));
  });
  eventObserver.observe({
    type: 'event',
    durationThreshold: EVENT_TIMING_THRESHOLD,
  } as PerformanceObserverInit);
  const longTasks: PerformanceEntry[] = [];
  const longTaskObserver = new PerformanceObserver((list) => {
    longTasks.push(...list.getEntries());
  });
  longTaskObserver.observe({ type: 'longtask' });

  return async (): Promise<Record<BrowserMetric, number>> => {
    const paintedAt = await afterNextPaint();
    // Event Timing queues an entry only once the frame has been presented.
    await afterNextPaint();
    await new Promise((resolve) => setTimeout(resolve, 50));
    beating = false;
    for (const type of INPUT_EVENTS) {
      window.removeEventListener(type, onInput, { capture: true });
    }
    for (const type of HANDLING_EVENTS) {
      window.removeEventListener(type, onHandling);
    }
    events.push(...(eventObserver.takeRecords() as PerformanceEventTiming[]));
    longTasks.push(...longTaskObserver.takeRecords());
    eventObserver.disconnect();
    longTaskObserver.disconnect();

    const paints = await Promise.all(inputPaints);
    const interactions = new Map<number, number>();
    for (const entry of events) {
      if (entry.interactionId && entry.startTime >= startedAt) {
        interactions.set(
          entry.interactionId,
          Math.max(interactions.get(entry.interactionId) ?? 0, entry.duration),
        );
      }
    }
    const unreported = Math.max(0, presses - interactions.size);
    return {
      nextPaint:
        (paints.length
          ? paints.reduce((sum, time) => sum + time, 0)
          : paintedAt - startedAt) * 1000,
      eventTiming:
        [...interactions.values()].reduce((sum, time) => sum + time, 0) +
        unreported * EVENT_TIMING_THRESHOLD,
      longestTask: longestGap * 1000,
      longTasks: longTasks
        .filter((entry) => entry.startTime >= startedAt)
        .reduce((sum, entry) => sum + entry.duration, 0),
    };
  };
}

async function measureRun(
  session: Session,
): Promise<Record<BrowserMetric, number>> {
  await session.prepare?.();
  gc?.();
  await afterNextPaint();
  const stop = record();
  await session.run();
  return stop();
}

export interface BrowserTimingOptions {
  /** Runs before those measured, for the JIT and the caches. */
  warmup: number;
  runs: number;
}

/** The median of each metric over the runs. */
export function measureInBrowser(options: BrowserTimingOptions): Measure {
  return async (session) => {
    for (let i = 0; i < options.warmup; i++) {
      await measureRun(session);
    }
    const runs: Record<BrowserMetric, number>[] = [];
    for (let i = 0; i < options.runs; i++) {
      runs.push(await measureRun(session));
    }
    return Object.fromEntries(
      Object.keys(BROWSER_METRICS).map((metric) => [
        metric,
        median(runs.map((run) => run[metric as BrowserMetric])),
      ]),
    );
  };
}
