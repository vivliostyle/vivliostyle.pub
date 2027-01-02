import { describe, expect, it } from 'vitest';

import type { FontCatalogFamily } from './catalog';
import {
  catalogCategories,
  catalogLanguageOptions,
  searchFontCatalog,
  subsetOfLanguage,
} from './catalog-search';

const family = (
  name: string,
  category = 'sans-serif',
  subsets = ['latin'],
): FontCatalogFamily => ({
  family: name,
  category,
  subsets,
  weights: { normal: [400], italic: [] },
});

const families = [
  family('Roboto'),
  family('Open Sans', 'sans-serif', ['latin', 'cyrillic']),
  family('Noto Sans JP', 'sans-serif', ['japanese', 'latin']),
  family('Noto Serif JP', 'serif', ['japanese', 'latin']),
  family('Roboto Slab', 'serif'),
  family('Sans Forgetica', 'display'),
  family('Josefin Sans'),
];

const names = (list: readonly FontCatalogFamily[]) =>
  list.map((it) => it.family);

describe('searchFontCatalog', () => {
  it('keeps the order of the catalog without a query', () => {
    expect(names(searchFontCatalog(families, { query: '  ' }))).toEqual(
      names(families),
    );
  });

  it('ranks exact names, then prefixes, then words, then anything else', () => {
    expect(names(searchFontCatalog(families, { query: 'sans' }))).toEqual([
      'Sans Forgetica',
      'Open Sans',
      'Noto Sans JP',
      'Josefin Sans',
    ]);
    expect(names(searchFontCatalog(families, { query: 'roboto' }))).toEqual([
      'Roboto',
      'Roboto Slab',
    ]);
  });

  it('ignores case, spaces and hyphens', () => {
    expect(names(searchFontCatalog(families, { query: 'opensans' }))).toEqual([
      'Open Sans',
    ]);
    expect(names(searchFontCatalog(families, { query: 'NOTO-SANS' }))).toEqual([
      'Noto Sans JP',
    ]);
    expect(names(searchFontCatalog(families, { query: 'ｊｐ' }))).toEqual([
      'Noto Sans JP',
      'Noto Serif JP',
    ]);
  });

  it('filters by subset and category', () => {
    expect(
      names(searchFontCatalog(families, { query: '', subset: 'japanese' })),
    ).toEqual(['Noto Sans JP', 'Noto Serif JP']);
    expect(
      names(
        searchFontCatalog(families, {
          query: 'noto',
          subset: 'japanese',
          category: 'serif',
        }),
      ),
    ).toEqual(['Noto Serif JP']);
  });
});

describe('subsetOfLanguage', () => {
  it.each([
    ['ja', 'japanese'],
    ['ja-JP', 'japanese'],
    ['en', 'latin'],
    ['fr-CA', 'latin'],
    ['vi', 'vietnamese'],
    ['ru', 'cyrillic'],
    ['el', 'greek'],
    ['ko', 'korean'],
    ['zh', 'chinese-simplified'],
    ['zh-CN', 'chinese-simplified'],
    ['zh-TW', 'chinese-traditional'],
    ['zh-Hant', 'chinese-traditional'],
    ['zh-HK', 'chinese-hongkong'],
    ['hi', 'devanagari'],
    ['ar', 'arabic'],
  ])('reads %s as %s', (language, subset) => {
    expect(subsetOfLanguage(language)).toBe(subset);
  });

  it('tells no subset for a missing or broken tag', () => {
    expect(subsetOfLanguage(undefined)).toBeUndefined();
    expect(subsetOfLanguage('')).toBeUndefined();
    expect(subsetOfLanguage('not a tag')).toBeUndefined();
  });

  it('tells no subset for a language of no known script', () => {
    expect(subsetOfLanguage('mul')).toBeUndefined();
  });
});

describe('catalogLanguageOptions', () => {
  it('offers the languages some family has, named in the locale', () => {
    expect(catalogLanguageOptions(families, 'en')).toEqual([
      { subset: 'cyrillic', label: 'Cyrillic' },
      { subset: 'japanese', label: 'Japanese' },
      { subset: 'latin', label: 'Latin' },
    ]);
    expect(
      catalogLanguageOptions(families, 'ja').map((it) => it.subset),
    ).toContain('japanese');
  });

  it('leaves out the subsets that are no language', () => {
    const options = catalogLanguageOptions(
      [family('Symbols', 'display', ['latin-ext', 'symbols', 'math'])],
      'en',
    );
    expect(options).toEqual([]);
  });
});

describe('catalogCategories', () => {
  it('lists the common categories first', () => {
    expect(
      catalogCategories([
        family('A', 'zany'),
        ...families,
        family('B', 'monospace'),
      ]),
    ).toEqual(['serif', 'sans-serif', 'display', 'monospace', 'zany']);
  });
});
