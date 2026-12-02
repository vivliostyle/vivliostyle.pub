// Writes the benchmarks of the pull request and of main, from the JSON that
// `vitest bench --outputJson` writes, as a markdown table.
import { existsSync, readFileSync } from 'node:fs';

const [mainPath, prPath] = process.argv.slice(2);

function medians(path) {
  const result = new Map();
  if (!path || !existsSync(path)) {
    return result;
  }
  const report = JSON.parse(readFileSync(path, 'utf8'));
  for (const file of report.files) {
    for (const group of file.groups) {
      const suite = group.fullName.split(' > ').slice(1).join(' > ');
      for (const benchmark of group.benchmarks) {
        result.set(`${suite} > ${benchmark.name}`, benchmark.median);
      }
    }
  }
  return result;
}

const main = medians(mainPath);
const pr = medians(prPath);
const ms = (value) => (value === undefined ? '—' : `${value.toFixed(2)} ms`);

const lines = [
  '## Editor benchmarks',
  '',
  'Median time of one run. Benchmarks are informational and never fail the check.',
  '',
  '| Benchmark | main | This PR | Change |',
  '| --- | ---: | ---: | ---: |',
];
for (const name of new Set([...pr.keys(), ...main.keys()])) {
  const before = main.get(name);
  const after = pr.get(name);
  const change =
    before === undefined || after === undefined
      ? '—'
      : `${after >= before ? '+' : ''}${(((after - before) / before) * 100).toFixed(1)}%`;
  lines.push(`| ${name} | ${ms(before)} | ${ms(after)} | ${change} |`);
}
if (main.size === 0) {
  lines.push('', 'main has no benchmarks to compare with.');
}
console.log(lines.join('\n'));
