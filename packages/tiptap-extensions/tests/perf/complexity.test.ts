// @vitest-environment happy-dom

import { declarations } from '../../testdata/complexity/declarations';
import { measureTime } from '../../testing/timing';
import { describeComplexity } from '../../testing/vitest';

describeComplexity(declarations, {
  measure: measureTime({ warmup: 3, runs: 7 }),
  metrics: ['time'],
  timeout: 120_000,
});
