import { it } from 'vitest';

import { declarations } from '@v/tiptap-extensions/testdata/complexity/declarations';
import {
  DEFAULT_MAX_SLOPES,
  describeDeclaration,
  fitSlope,
  measureAlong,
  type Order,
  type Point,
} from '@v/tiptap-extensions/testing/complexity';
import { browserOperations } from './browser-operations';
import { BROWSER_METRICS, measureInBrowser } from './browser-timing';

export interface BrowserComplexity {
  operation: string;
  axis: string;
  order: Order;
  maxSlope: number;
  /** Why the time in Node grows faster than the order, if it does. */
  knownReason?: string;
  metrics: {
    name: string;
    unit: string;
    points: Point[];
    /** Absent for a metric no slope is fitted to. */
    slope?: number;
  }[];
}

declare module 'vitest' {
  interface TaskMeta {
    browserComplexity?: BrowserComplexity;
  }
}

const measure = measureInBrowser({ warmup: 1, runs: 5 });

// Nothing is asserted of the slopes yet: the job that runs this shows them
// in a table, until the numbers on CI are known to be steady.
for (const declaration of declarations) {
  const browser = browserOperations.get(declaration.operation);
  if (!browser) {
    throw new Error(`No browser operation for ${declaration.operation.name}`);
  }
  it(describeDeclaration(declaration), { timeout: 600_000 }, async ({
    task,
    annotate,
  }) => {
    const measured = await measureAlong(
      { ...declaration, operation: browser.operation },
      measure,
    );
    const metrics = browser.metrics.map((name) => {
      const points = measured.get(name) ?? [];
      const { unit, fitted } = BROWSER_METRICS[name];
      return { name, unit, points, ...(fitted && { slope: fitSlope(points) }) };
    });
    task.meta.browserComplexity = {
      operation: declaration.operation.name,
      axis: declaration.axis.name,
      order: declaration.order,
      maxSlope: declaration.maxSlope ?? DEFAULT_MAX_SLOPES[declaration.order],
      ...(declaration.fails?.time && {
        knownReason: declaration.fails.time.reason,
      }),
      metrics,
    };
    await annotate(
      metrics
        .filter((metric) => metric.slope !== undefined)
        .map((metric) => `${metric.name} ${metric.slope?.toFixed(2)}`)
        .join(', '),
    );
  });
}
