import { describe, expect, it } from 'vitest';

import {
  type EditorCase,
  failureReason,
  type Mismatch,
  runCase,
  stepsOf,
} from './case';
import {
  assertSlope,
  type ComplexityDeclaration,
  DEFAULT_MAX_SLOPES,
  DEFAULT_SCALES,
  describeDeclaration,
  type Measure,
  measureAlong,
  type Order,
  type Point,
} from './complexity';
import {
  type DriverFactory,
  type DriverTarget,
  UnsupportedStep,
} from './driver';

export interface CaseSuite {
  title: string;
  cases: readonly EditorCase[];
}

/**
 * Fails the test unless the mismatches match the case's `fails` reason: none
 * for a case that should pass, at least one for a case that should fail.
 */
export function assertOutcome(
  mismatches: readonly Mismatch[],
  reason: string | undefined,
): void {
  if (reason !== undefined) {
    if (mismatches.length === 0) {
      throw new Error(
        `The case passes now, so remove its \`fails\` reason: ${reason}`,
      );
    }
    return;
  }
  for (const mismatch of mismatches) {
    if ('error' in mismatch) {
      expect
        .soft(() => {
          throw mismatch.error;
        }, mismatch.label)
        .not.toThrow();
    } else {
      expect.soft(mismatch.actual, mismatch.label).toEqual(mismatch.expected);
    }
  }
}

/** Registers every case of the suites as a test that runs on `createDriver`. */
export function describeCases(
  target: DriverTarget,
  createDriver: DriverFactory,
  suites: readonly CaseSuite[],
): void {
  for (const suite of suites) {
    const cases = suite.cases.filter(
      (testCase) =>
        (!testCase.only || testCase.only === target.name) &&
        testCase.platform === target.platform,
    );
    if (cases.length === 0) {
      continue;
    }
    describe(suite.title, () => {
      for (const testCase of cases) {
        const reason = failureReason(testCase, target);
        const name = reason ? `${testCase.name} (${reason})` : testCase.name;
        it(name, async (context) => {
          const driver = await createDriver();
          try {
            if (!stepsOf(testCase).every((step) => driver.supports(step))) {
              context.skip();
            }
            let mismatches: Mismatch[];
            try {
              mismatches = await runCase(driver, testCase);
            } catch (error) {
              if (error instanceof UnsupportedStep) {
                context.skip(error.message);
              }
              throw error;
            }
            assertOutcome(mismatches, reason);
          } finally {
            driver.destroy();
          }
        });
      }
    });
  }
}

export interface ComplexityOptions {
  measure: Measure;
  /** The metrics `measure` returns, each checked by a test of its own. */
  metrics: readonly string[];
  scales?: readonly number[];
  maxSlopes?: Readonly<Record<Order, number>>;
  timeout?: number;
}

/**
 * Registers a test for every metric of every declaration. The metrics of a
 * declaration share one measurement, which a failed test drops so that a
 * retry measures again.
 */
export function describeComplexity(
  declarations: readonly ComplexityDeclaration[],
  options: ComplexityOptions,
): void {
  const { measure, metrics, scales = DEFAULT_SCALES } = options;
  for (const declaration of declarations) {
    let measured: Promise<Map<string, Point[]>> | null = null;
    describe(describeDeclaration(declaration), () => {
      for (const metric of metrics) {
        const reason = declaration.fails?.[metric]?.reason;
        const name = reason ? `${metric} (${reason})` : metric;
        it(name, { timeout: options.timeout }, async ({
          annotate,
          onTestFailed,
        }) => {
          onTestFailed(() => {
            measured = null;
          });
          measured ??= measureAlong(declaration, measure, scales);
          const points = (await measured).get(metric);
          if (!points) {
            throw new Error(`The measure has no metric ${metric}`);
          }
          const slope = assertSlope(
            declaration,
            metric,
            points,
            options.maxSlopes ?? DEFAULT_MAX_SLOPES,
          );
          await annotate(`slope ${slope.toFixed(2)}`);
        });
      }
    });
  }
}
