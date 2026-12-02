// @vitest-environment happy-dom

import { describeComplexity } from '../testing/vitest';
import { measureWork, WORK_METRICS } from '../testing/work-counters';
import { declarations } from './complexity/declarations';

// Counts are exact, so a few scales show the slope; the time of the larger
// documents is left to the perf project.
describeComplexity(declarations, {
  measure: measureWork,
  metrics: WORK_METRICS,
  scales: [1, 2, 4, 8],
});
