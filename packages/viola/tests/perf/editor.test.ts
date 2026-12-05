import { it } from 'vitest';

import { declarations } from '@v/tiptap-extensions/testdata/complexity/declarations';
import {
  assertSlope,
  type ComplexityDeclaration,
  DEFAULT_MAX_SLOPES,
  describeDeclaration,
  type Failure,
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
  metrics: {
    name: string;
    unit: string;
    points: Point[];
    /** Absent for a metric no slope is fitted to. */
    slope?: number;
    checked: boolean;
    /** Why it grows faster than the order, as the declaration says. */
    failure?: Failure;
    /** Why the slope does not agree with the declaration. */
    error?: string;
  }[];
}

declare module 'vitest' {
  interface TaskMeta {
    browserComplexity?: BrowserComplexity;
  }
}

const measure = measureInBrowser({ warmup: 1, runs: 5 });

for (const declaration of declarations) {
  const browser = browserOperations.get(declaration.operation);
  if (!browser) {
    throw new Error(`No browser operation for ${declaration.operation.name}`);
  }
  it(describeDeclaration(declaration), { timeout: 600_000 }, async ({
    task,
    annotate,
  }) => {
    // A retry keeps the meta of the attempt before, which an attempt that
    // fails before measuring would otherwise report as its own.
    delete task.meta.browserComplexity;
    const fails: ComplexityDeclaration['fails'] = declaration.fails;
    for (const [name, { checked }] of Object.entries(BROWSER_METRICS)) {
      const measures = browser.metrics.some((metric) => metric === name);
      if (fails?.[name] && !(checked && measures)) {
        throw new Error(
          `"${describeDeclaration(declaration)}" gives a \`fails\` reason for ${name}, which is not checked for it`,
        );
      }
    }
    const measured = await measureAlong(
      { ...declaration, operation: browser.operation },
      measure,
    );
    const metrics = browser.metrics.map((name) => {
      const points = measured.get(name) ?? [];
      const { unit, fitted, checked } = BROWSER_METRICS[name];
      const failure = fails?.[name];
      const metric: BrowserComplexity['metrics'][number] = {
        name,
        unit,
        points,
        checked,
        ...(failure && { failure }),
      };
      if (!fitted) {
        return metric;
      }
      metric.slope = fitSlope(points);
      if (checked) {
        try {
          assertSlope(declaration, name, points);
        } catch (error) {
          metric.error = error instanceof Error ? error.message : String(error);
        }
      }
      return metric;
    });
    task.meta.browserComplexity = {
      operation: declaration.operation.name,
      axis: declaration.axis.name,
      order: declaration.order,
      maxSlope: declaration.maxSlope ?? DEFAULT_MAX_SLOPES[declaration.order],
      metrics,
    };
    await annotate(
      metrics
        .filter((metric) => metric.slope !== undefined)
        .map((metric) => `${metric.name} ${metric.slope?.toFixed(2)}`)
        .join(', '),
    );
    const errors = metrics.flatMap((metric) => metric.error ?? []);
    if (errors.length > 0) {
      throw new Error(errors.join('\n'));
    }
  });
}
