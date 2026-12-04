// Writes the benchmarks of the pull request and of main, from the JSON that
// `vitest bench --outputJson` writes, as a markdown table. Given a third path,
// it also writes there a comment for the pull request if a benchmark slowed
// down, and sets the step's `regressed` output.
import {
  appendFileSync,
  existsSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';

const [mainPath, prPath, commentPath] = process.argv.slice(2);

// Shared runners vary by tens of percent between runs, so a slowdown counts
// only when it is large and even the fastest run of the pull request is slower
// than main's median.
const SLOWDOWN = 1.25;

function results(path) {
  const result = new Map();
  if (!path || !existsSync(path)) {
    return result;
  }
  const report = JSON.parse(readFileSync(path, 'utf8'));
  for (const file of report.files) {
    for (const group of file.groups) {
      const suite = group.fullName.split(' > ').slice(1).join(' > ');
      for (const benchmark of group.benchmarks) {
        result.set(`${suite} > ${benchmark.name}`, benchmark);
      }
    }
  }
  return result;
}

const main = results(mainPath);
const pr = results(prPath);
const ms = (value) => (value === undefined ? '—' : `${value.toFixed(2)} ms`);

const rows = [...new Set([...pr.keys(), ...main.keys()])].map((name) => {
  const before = main.get(name);
  const after = pr.get(name);
  const regressed =
    before !== undefined &&
    after !== undefined &&
    after.median >= before.median * SLOWDOWN &&
    after.min > before.median;
  const change =
    before === undefined || after === undefined
      ? '—'
      : `${after.median >= before.median ? '+' : ''}${(((after.median - before.median) / before.median) * 100).toFixed(1)}%`;
  return {
    regressed,
    line: `| ${name} | ${ms(before?.median)} | ${ms(after?.median)} | ${change}${regressed ? ' ⚠️' : ''} |`,
  };
});

const threshold = `${Math.round((SLOWDOWN - 1) * 100)}%`;
const table = [
  '| Benchmark | main | This PR | Change |',
  '| --- | ---: | ---: | ---: |',
  ...rows.map((row) => row.line),
];

const summary = [
  '## Editor benchmarks',
  '',
  `Median time of one run. Benchmarks never fail the check; ⚠️ marks those at least ${threshold} slower than main, which the pull request is told of in a comment.`,
  '',
  ...table,
];
if (main.size === 0) {
  summary.push('', 'main has no benchmarks to compare with.');
}
console.log(summary.join('\n'));

const regressed = rows.filter((row) => row.regressed).length;
if (commentPath && regressed > 0) {
  const { GITHUB_SERVER_URL, GITHUB_REPOSITORY, GITHUB_RUN_ID } = process.env;
  const run = `${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID}`;
  writeFileSync(
    commentPath,
    [
      '## Editor benchmarks',
      '',
      `${regressed === 1 ? 'One benchmark is' : `${regressed} benchmarks are`} at least ${threshold} slower than on main (⚠️). Timing on shared runners varies, so check whether the change explains it, or [run the benchmarks again](${run}).`,
      '',
      ...table,
      '',
    ].join('\n'),
  );
}
if (process.env.GITHUB_OUTPUT) {
  appendFileSync(process.env.GITHUB_OUTPUT, `regressed=${regressed > 0}\n`);
}
