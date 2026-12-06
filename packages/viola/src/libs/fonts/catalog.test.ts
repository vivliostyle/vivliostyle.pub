import * as v from 'valibot';
import { expect, test } from 'vitest';

import {
  type FontCatalog,
  loadFontCatalog,
  serializeFontCatalog,
} from './catalog';
import { normalizeGoogleFonts } from './catalog-google';

// The shape of an answer of the Web Fonts Developer API with `capability=VF`
const response = {
  kind: 'webfonts#webfontList',
  items: [
    {
      family: 'Roboto',
      variants: ['100', '100italic', 'regular', 'italic', '900', '900italic'],
      subsets: ['cyrillic', 'latin', 'latin-ext'],
      version: 'v48',
      lastModified: '2025-02-10',
      files: { regular: 'https://fonts.gstatic.com/s/roboto/v48/a.ttf' },
      category: 'sans-serif',
      kind: 'webfonts#webfont',
      menu: 'https://fonts.gstatic.com/s/roboto/v48/b.ttf',
      axes: [
        { tag: 'wdth', start: 75, end: 100 },
        { tag: 'wght', start: 100, end: 900 },
      ],
    },
    {
      family: 'Noto Serif JP',
      variants: ['regular'],
      subsets: ['japanese', 'latin'],
      category: 'serif',
      axes: [{ tag: 'wght', start: 200, end: 900 }],
    },
    {
      family: 'Yuji Syuku',
      variants: ['regular'],
      subsets: ['japanese', 'latin'],
      category: 'serif',
    },
    {
      family: 'Lobster Two',
      variants: ['700italic', '700', 'italic', 'regular'],
      subsets: ['latin'],
      category: 'display',
    },
  ],
};

const catalog: FontCatalog<'google'> = {
  provider: 'google',
  families: [
    {
      family: 'Roboto',
      category: 'sans-serif',
      subsets: ['cyrillic', 'latin', 'latin-ext'],
      weights: { normal: [100, 400, 900], italic: [100, 400, 900] },
      axes: [
        { tag: 'wdth', min: 75, max: 100 },
        { tag: 'wght', min: 100, max: 900 },
      ],
    },
    {
      family: 'Noto Serif JP',
      category: 'serif',
      subsets: ['japanese', 'latin'],
      weights: { normal: [400], italic: [] },
      axes: [{ tag: 'wght', min: 200, max: 900 }],
    },
    {
      family: 'Yuji Syuku',
      category: 'serif',
      subsets: ['japanese', 'latin'],
      weights: { normal: [400], italic: [] },
    },
    {
      family: 'Lobster Two',
      category: 'display',
      subsets: ['latin'],
      weights: { normal: [400, 700], italic: [400, 700] },
    },
  ],
};

test('normalizes an answer of Google Fonts, keeping its order', () => {
  expect(normalizeGoogleFonts(response)).toEqual(catalog);
});

test.each([
  ['an error answer', { error: { code: 403 } }],
  ['an item without a family', { items: [{ variants: [] }] }],
  [
    'an unknown variant',
    {
      items: [
        { family: 'A', category: 'serif', subsets: [], variants: ['bold'] },
      ],
    },
  ],
  [
    'a malformed axis',
    {
      items: [
        {
          family: 'A',
          category: 'serif',
          subsets: [],
          variants: ['regular'],
          axes: [{ tag: 'wght' }],
        },
      ],
    },
  ],
])('refuses %s', (_, malformed) => {
  expect(() => normalizeGoogleFonts(malformed)).toThrow(v.ValiError);
});

test('serializes one family per line and reads back the same', () => {
  const text = serializeFontCatalog(catalog);
  expect(text.split('\n')).toHaveLength(catalog.families.length + 3);
  expect(JSON.parse(text)).toEqual(catalog);
});

test('loads a catalog and refuses a malformed one', async () => {
  const answer = (body: unknown, status = 200) =>
    (async () =>
      new Response(JSON.stringify(body), { status })) as typeof fetch;
  await expect(
    loadFontCatalog('/c.json', 'google', answer(catalog)),
  ).resolves.toEqual(catalog);
  await expect(
    loadFontCatalog('/c.json', 'google', answer({ provider: 'google' })),
  ).rejects.toThrow(v.ValiError);
  await expect(
    loadFontCatalog('/c.json', 'other', answer(catalog)),
  ).rejects.toThrow(v.ValiError);
  await expect(
    loadFontCatalog('/c.json', 'google', answer({}, 404)),
  ).rejects.toThrow(/404/);
});
