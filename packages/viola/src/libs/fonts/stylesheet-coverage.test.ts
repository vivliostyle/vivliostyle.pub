import { describe, expect, it } from 'vitest';

import { readStylesheetCoverage } from './stylesheet-coverage';

const face = (family: string, range?: string) => `@font-face {
  font-family: '${family}';
  src: url(https://fonts.example/a.woff2) format('woff2');
  ${range ? `unicode-range: ${range};` : ''}
}`;

describe('readStylesheetCoverage', () => {
  it('joins the ranges of the faces of each family', () => {
    const coverage = readStylesheetCoverage(
      [
        face('Roboto Mono', 'U+0400-045F'),
        face('Roboto Mono', 'U+0000-00FF, U+0131'),
        face('Other', 'U+3041-3096'),
      ].join('\n'),
    );
    expect(coverage.get('roboto mono')).toEqual([
      [0x0, 0xff],
      [0x131, 0x131],
      [0x400, 0x45f],
    ]);
    expect(coverage.get('other')).toEqual([[0x3041, 0x3096]]);
  });

  it('knows nothing of a family with a face that tells no range', () => {
    const coverage = readStylesheetCoverage(
      face('A', 'U+41') + face('A') + face('B', 'nonsense'),
    );
    expect(coverage.size).toBe(0);
  });
});
