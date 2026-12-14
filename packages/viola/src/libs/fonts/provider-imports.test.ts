import { describe, expect, it } from 'vitest';

import type { Css2Family } from './css2';
import { readProjectFonts } from './project-fonts';
import { defineCss2Provider } from './provider';
import { findProviderFamily, setProviderFamily } from './provider-imports';

const provider = defineCss2Provider({
  id: 'example',
  name: 'Example Fonts',
  stylesheetUrl: 'https://fonts.example.test/css2',
  fontOrigins: ['https://files.example.test'],
  features: { variableAxes: true, textSubset: true, unicodeRangeSubsets: true },
});

const API = 'https://fonts.example.test/css2';

const lato: Css2Family = {
  family: 'Lato',
  axes: ['wght'],
  tuples: [[400], [700]],
};

describe('setProviderFamily', () => {
  it('imports the family when the stylesheet has no import of the provider', () => {
    expect(setProviderFamily('', lato, provider)).toBe(
      `@import url("${API}?family=Lato:wght@400;700");\n`,
    );
    expect(
      setProviderFamily(
        '@import url("https://other.test/fonts.css");\n\nbody { color: red; }\n',
        lato,
        provider,
      ),
    ).toBe(
      `@import url("https://other.test/fonts.css");\n@import url("${API}?family=Lato:wght@400;700");\n\nbody { color: red; }\n`,
    );
  });

  it('adds the family to the import of the provider', () => {
    expect(
      setProviderFamily(
        `@import url("${API}?family=Roboto&display=swap");\n`,
        lato,
        provider,
      ),
    ).toBe(
      `@import url("${API}?family=Roboto&family=Lato:wght@400;700&display=swap");\n`,
    );
  });

  it('replaces what the import asks of the family, in its place', () => {
    expect(
      setProviderFamily(
        `@import url("${API}?family=lato:wght@100&family=Roboto");\n`,
        lato,
        provider,
      ),
    ).toBe(`@import url("${API}?family=Lato:wght@400;700&family=Roboto");\n`);
  });

  it('takes the family out of the other imports of the provider', () => {
    const css = [
      `@import url("${API}?family=Roboto");`,
      `@import url("${API}?family=Lato:wght@100&family=Inter");`,
      `@import url("${API}?family=Lato:wght@900");`,
      '',
    ].join('\n');
    expect(setProviderFamily(css, lato, provider)).toBe(
      [
        `@import url("${API}?family=Roboto");`,
        `@import url("${API}?family=Lato:wght@400;700&family=Inter");`,
        '',
      ].join('\n'),
    );
  });

  it('leaves alone imports with conditions, of a text, or that CSS ignores', () => {
    const css = [
      `@import url("${API}?family=Inter") print;`,
      `@import url("${API}?family=Lato&text=Lato");`,
      'body { color: red; }',
      `@import url("${API}?family=Lato");`,
      '',
    ].join('\n');
    expect(setProviderFamily(css, lato, provider)).toBe(
      [
        `@import url("${API}?family=Inter") print;`,
        `@import url("${API}?family=Lato&text=Lato");`,
        `@import url("${API}?family=Lato:wght@400;700");`,
        'body { color: red; }',
        `@import url("${API}?family=Lato");`,
        '',
      ].join('\n'),
    );
  });
});

describe('findProviderFamily', () => {
  const read = (stylesheets: { path: string; css: string }[]) =>
    readProjectFonts(stylesheets, { providers: [provider], entryContext: '' })
      .stylesheets;

  it('finds what the preferred stylesheet asks of the family', () => {
    const stylesheets = read([
      { path: 'style.css', css: `@import url("${API}?family=Lato:wght@100");` },
      {
        path: 'fonts.css',
        css: `@import url("${API}?family=Roboto&family=lato:wght@700");`,
      },
    ]);
    expect(
      findProviderFamily(stylesheets, 'example', 'Lato', 'fonts.css'),
    ).toEqual({ family: 'lato', axes: ['wght'], tuples: [[700]] });
    expect(
      findProviderFamily(stylesheets, 'example', 'Lato', 'other.css'),
    ).toEqual({ family: 'Lato', axes: ['wght'], tuples: [[100]] });
    expect(
      findProviderFamily(stylesheets, 'example', 'Inter', 'fonts.css'),
    ).toBeUndefined();
  });
});
