// Writes the complexity the editor shows in the browser, from the JSON report
// of `vitest run` on the browser perf tests, as a markdown table. Given a
// second path, it also writes there a comment for the pull request if a test
// failed or there is no report, and sets the step's `failed` output.
import {
  appendFileSync,
  existsSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';

const [reportPath, commentPath] = process.argv.slice(2);

const title = '## Editor in the browser';

/** Writes the comment unless `failures` is empty, and the step's output. */
function finish(lead, failures) {
  if (commentPath && failures.length > 0) {
    const { GITHUB_SERVER_URL, GITHUB_REPOSITORY, GITHUB_RUN_ID } = process.env;
    const run = `${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID}`;
    writeFileSync(
      commentPath,
      [title, '', `${lead} See [the run](${run}).`, '', ...failures, ''].join(
        '\n',
      ),
    );
  }
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(
      process.env.GITHUB_OUTPUT,
      `failed=${failures.length > 0}\n`,
    );
  }
}

if (!reportPath || !existsSync(reportPath)) {
  console.log(
    [title, '', 'The browser perf tests wrote no report.'].join('\n'),
  );
  // The job fails then, and a comment left by an earlier run would not be
  // about this one.
  finish('The browser perf tests wrote no report.', [
    '- The tests did not finish, or did not start.',
  ]);
  process.exit(0);
}

const report = JSON.parse(readFileSync(reportPath, 'utf8'));
const tests = report.testResults.flatMap((file) => file.assertionResults);
const results = tests.filter((test) => test.meta?.browserComplexity);
const failed = tests.filter((test) => test.status === 'failed');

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

const reasons = [];
const table = [
  `| Declaration | Metric | ${scales.map((scale) => `×${scale}`).join(' | ')} | Slope |`,
  `| --- | --- | ${scales.map(() => '---:').join(' | ')} | ---: |`,
];
for (const test of results) {
  const result = test.meta.browserComplexity;
  let declaration = `${result.operation} is ${result.order} in ${result.axis}`;
  for (const metric of result.metrics) {
    const works = scales.map((scale) => {
      const point = metric.points.find((point) => point.scale === scale);
      return point ? format(inMilliseconds(point.work, metric.unit)) : '—';
    });
    let slope = metric.slope === undefined ? '—' : metric.slope.toFixed(2);
    if (metric.error) {
      slope += ' ❌';
    } else if (metric.failure) {
      if (!reasons.includes(metric.failure.reason)) {
        reasons.push(metric.failure.reason);
      }
      slope += ` (${metric.failure.now} [${reasons.indexOf(metric.failure.reason) + 1}])`;
    } else if (metric.slope !== undefined && metric.slope >= result.maxSlope) {
      slope += ' ⚠️';
    }
    const name = metric.checked ? `**${metric.name}**` : metric.name;
    table.push(
      `| ${declaration} | ${name} | ${works.join(' | ')} | ${slope} |`,
    );
    declaration = '';
  }
}

const lines = [
  title,
  '',
  'Each operation is measured with one size grown from ×1 to ×32 and the others held fixed, in Chromium on the app’s editor. The slope of log(work) over log(scale) is how many powers of the size the work grows by. The slopes of the metrics in bold are checked as in the time tests in Node: ❌ marks one beyond what the declared order allows, or one the declaration says grows faster that does not any more; one that grows faster for a reason the declaration gives shows the order it grows by now. The others are shown only, and ⚠️ marks one beyond the order. Times are in milliseconds, summed over a run (which types or pastes as many units as the size of the edit), the median of the runs.',
  '',
  '- **nextPaint**: the main thread’s time on the key presses and pastes, handling each and rendering the frame that shows it, without the wait for that frame (where there is no input, the run and the frame after it)',
  '- **eventTiming**: the durations Event Timing gives the key presses, the wait for the frame included; one under 16 ms, which it does not report, counts as 16 ms',
  '- **longestTask**: the longest the main thread was busy at a stretch, where there is no input',
  '- **longTasks**: the total of the tasks of 50 ms or more the Long Tasks API reports; no slope is fitted to it',
  '',
  ...table,
];

if (reasons.length > 0) {
  lines.push(
    '',
    'Why it grows faster than the order, as the declarations say:',
    '',
    ...reasons.map((reason, index) => `${index + 1}. ${reason}`),
  );
}

// The meta and the last failure message are of the last attempt, which the
// table shows.
const failures = failed.flatMap((test) => {
  const errors =
    test.meta?.browserComplexity?.metrics.flatMap(
      (metric) => metric.error ?? [],
    ) ?? [];
  if (errors.length > 0) {
    return errors.map((error) => `- ${error}`);
  }
  const message = (test.failureMessages.at(-1) ?? '').split('\n')[0];
  return [`- ${test.fullName}: ${message}`];
});
// A file that fails to load has no tests to list.
for (const file of report.testResults) {
  if (file.status === 'failed' && file.message) {
    failures.push(`- ${file.name}: ${file.message.split('\n')[0]}`);
  }
}
if (failures.length > 0) {
  lines.push('', 'These failed:', '', ...failures);
}

console.log(lines.join('\n'));

finish(
  'The complexity the editor shows in Chromium no longer matches its declarations, after measuring again on failure. The job’s summary has every slope.',
  failures,
);
