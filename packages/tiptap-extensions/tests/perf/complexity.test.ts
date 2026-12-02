// @vitest-environment happy-dom

import { measureTime } from '../../testing/timing';
import { describeComplexity } from '../../testing/vitest';
import { declarations } from '../complexity/declarations';

describeComplexity(declarations, {
  measure: measureTime({ warmup: 3, runs: 7 }),
  metrics: ['time'],
  timeout: 120_000,
});
