// Writes the complexity the editor shows in the browser, from the JSON report
// of `vitest run` on the browser perf tests, as a markdown table.
import { existsSync, readFileSync } from 'node:fs';

const [reportPath] = process.argv.slice(2);

const lines = ['## Editor in the browser', ''];

if (!reportPath || !existsSync(reportPath)) {
  lines.push('The browser perf tests wrote no report.');
  console.log(lines.join('\n'));
  process.exit(0);
}

const report = JSON.parse(readFileSync(reportPath, 'utf8'));
const tests = report.testResults.flatMap((file) => file.assertionResults);
const results = tests.filter((test) => test.meta?.browserComplexity);
const broken = tests.filter((test) => test.status === 'failed');

const scales = [
  ...new Set(
    results.flatMap((test) =>
      test.meta.browserComplexity.metrics.flatMap((metric) =>
        metric.points.map((point) => point.scale),
      ),
    ),
  ),
].sort((a, b) => a - b);

const inMilliseconds = (work, unit) => (unit === 'µs' ? work / 1000 : work);
const format = (ms) => (ms < 10 ? ms.toFixed(2) : ms.toFixed(1));

lines.push(
  'Each operation is measured with one size grown from ×1 to ×32 and the others held fixed, in Chromium on the app’s editor. The slope of log(work) over log(scale) is how many powers of the size the work grows by; ❌ marks one beyond what the declared order allows. Times are in milliseconds, summed over a run (which types or pastes as many units as the size of the edit), the median of the runs. Nothing here fails the check yet.',
  '',
  '- **nextPaint**: the main thread’s time on the key presses and pastes, handling each and rendering the frame that shows it, without the wait for that frame (where there is no input, the run and the frame after it)',
  '- **eventTiming**: the durations Event Timing gives the key presses, the wait for the frame included; one under 16 ms, which it does not report, counts as 16 ms',
  '- **longestTask**: the longest the main thread was busy at a stretch, where there is no input',
  '- **longTasks**: the total of the tasks of 50 ms or more the Long Tasks API reports; no slope is fitted to it',
  '',
  `| Declaration | Metric | ${scales.map((scale) => `×${scale}`).join(' | ')} | Slope |`,
  `| --- | --- | ${scales.map(() => '---:').join(' | ')} | ---: |`,
);

const reasons = [];
for (const test of results) {
  const result = test.meta.browserComplexity;
  let declaration = `${result.operation} is ${result.order} in ${result.axis}`;
  if (result.knownReason) {
    reasons.push(result.knownReason);
    declaration += ` [${reasons.length}]`;
  }
  for (const metric of result.metrics) {
    const works = scales.map((scale) => {
      const point = metric.points.find((point) => point.scale === scale);
      return point ? format(inMilliseconds(point.work, metric.unit)) : '—';
    });
    const slope =
      metric.slope === undefined
        ? '—'
        : `${metric.slope.toFixed(2)}${metric.slope < result.maxSlope ? '' : ' ❌'}`;
    lines.push(
      `| ${declaration} | ${metric.name} | ${works.join(' | ')} | ${slope} |`,
    );
    declaration = '';
  }
}

if (reasons.length > 0) {
  lines.push(
    '',
    'Why the time in Node grows faster than the order, as the declarations say:',
    '',
    ...reasons.map((reason, index) => `${index + 1}. ${reason}`),
  );
}

if (broken.length > 0) {
  lines.push(
    '',
    'These could not be measured:',
    '',
    ...broken.map(
      (test) =>
        `- ${test.fullName}: ${(test.failureMessages[0] ?? '').split('\n')[0]}`,
    ),
  );
}

console.log(lines.join('\n'));
