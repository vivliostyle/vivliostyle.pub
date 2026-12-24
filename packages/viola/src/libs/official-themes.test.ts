import { describe, expect, it } from 'vitest';

import {
  mergeOfficialThemes,
  normalizeOfficialTheme,
  type OfficialTheme,
} from './official-themes';

const packageJson = (template?: unknown) => ({
  name: '@vivliostyle/theme-example',
  version: '1.2.3',
  description: 'An example',
  vivliostyle: {
    theme: { name: 'Example', i18n: { ja: { description: '例' } } },
    template,
  },
});

describe('normalizeOfficialTheme', () => {
  it('reads the metadata and every template', () => {
    expect(
      normalizeOfficialTheme(
        packageJson({
          first: { name: 'First', source: './templates/first' },
          second: { name: 'Second', source: './templates/second/' },
        }),
      ),
    ).toEqual([
      '@vivliostyle/theme-example',
      {
        version: '1.2.3',
        title: 'Example',
        description: { en: 'An example', ja: '例' },
        templates: [
          { id: 'first', name: 'First', path: 'templates/first' },
          { id: 'second', name: 'Second', path: 'templates/second' },
        ],
        thumbnail: '/_theme-thumbnails/example.webp',
      },
    ]);
  });

  it('gives a theme without templates an empty list', () => {
    expect(normalizeOfficialTheme(packageJson())[1].templates).toEqual([]);
  });

  it.each([
    'gh:vivliostyle/themes/templates/a',
    './../outside',
    './templates/../../outside',
    '/absolute',
    './',
  ])('refuses the template source %s', (source) => {
    expect(() =>
      normalizeOfficialTheme(packageJson({ a: { name: 'A', source } })),
    ).toThrow();
  });
});

describe('mergeOfficialThemes', () => {
  const theme = (version: string) => ({ version }) as OfficialTheme;

  it('keeps the order of the previous catalog and adds new themes after it', () => {
    const merged = mergeOfficialThemes({ b: theme('1'), a: theme('1') }, [
      ['d', theme('1')],
      ['a', theme('2')],
      ['c', theme('1')],
      ['b', theme('1')],
    ]);
    expect(Object.keys(merged)).toEqual(['b', 'a', 'c', 'd']);
    expect(merged.a.version).toBe('2');
  });

  it('refuses to drop a theme', () => {
    expect(() =>
      mergeOfficialThemes({ a: theme('1'), b: theme('1') }, [
        ['a', theme('1')],
      ]),
    ).toThrow('b');
  });
});
