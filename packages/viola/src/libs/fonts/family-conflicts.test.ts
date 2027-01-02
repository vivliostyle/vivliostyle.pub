import { describe, expect, it } from 'vitest';

import { findFamilyConflict } from './family-conflicts';
import { readProjectFonts } from './project-fonts';
import { defineCss2Provider } from './provider';

const provider = defineCss2Provider({
  id: 'example',
  name: 'Example Fonts',
  stylesheetUrl: 'https://fonts.example.test/css2',
  fontOrigins: ['https://files.example.test'],
  features: { variableAxes: true, textSubset: true, unicodeRangeSubsets: true },
});

const providerUrl = provider.buildStylesheetUrl({
  families: [{ family: 'Noto Sans JP', axes: ['wght'], tuples: [[400]] }],
});

const css = `@import url("${providerUrl}");
@import url("https://kit.example.test/abc.css");
@font-face { font-family: "Test Sans"; src: url("assets/fonts/TestSans-Regular.woff2"); }
@font-face { font-family: Shared; src: url("assets/fonts/Shared.woff2"); }
`;

const { fonts: projectFonts } = readProjectFonts([{ path: 'fonts.css', css }], {
  providers: [provider],
  entryContext: '',
  fetchedStylesheets: new Map([
    [
      'https://kit.example.test/abc.css',
      [
        '@font-face { font-family: "Kit Serif"; src: url(a.woff2); } @font-face { font-family: shared; src: url(b.woff2); }',
      ],
    ],
  ]),
});

const themeFonts = readProjectFonts(
  [
    {
      path: '',
      css: '@font-face { font-family: "Theme Gothic"; src: url(t.woff2); }',
    },
  ],
  { providers: [provider], entryContext: '' },
).fonts;

const asset = { kind: 'asset', path: 'assets/fonts/New.woff2' } as const;

describe('findFamilyConflict', () => {
  it('finds no conflict for a new family', () => {
    expect(
      findFamilyConflict('Brand New', asset, { projectFonts, themeFonts }),
    ).toBeUndefined();
  });

  it('takes a file added to a family of uploaded files as another face', () => {
    expect(
      findFamilyConflict('Test Sans', asset, { projectFonts, themeFonts }),
    ).toBeUndefined();
  });

  it('takes the name as it will be written, without spaces at its ends', () => {
    expect(
      findFamilyConflict('  shared ', asset, { projectFonts, themeFonts })
        ?.family,
    ).toBe('shared');
  });

  it('tells apart names that differ in the spaces inside them, as CSS does', () => {
    expect(
      findFamilyConflict('Kit  Serif', asset, { projectFonts, themeFonts }),
    ).toBeUndefined();
  });

  it("finds a provider's family, whatever its case", () => {
    expect(
      findFamilyConflict('noto sans jp', asset, { projectFonts, themeFonts }),
    ).toEqual({
      family: 'noto sans jp',
      sources: [{ kind: 'provider', providerId: 'example', url: providerUrl }],
      theme: false,
    });
  });

  it('takes the same provider as another face', () => {
    expect(
      findFamilyConflict(
        'Noto Sans JP',
        { kind: 'provider', providerId: 'example', url: 'https://other' },
        { projectFonts, themeFonts },
      ),
    ).toBeUndefined();
  });

  it("finds a family of an external stylesheet's fetched content", () => {
    expect(
      findFamilyConflict('Kit Serif', asset, { projectFonts, themeFonts })
        ?.sources,
    ).toEqual([{ kind: 'external', url: 'https://kit.example.test/abc.css' }]);
  });

  it('lists each other source of a family once', () => {
    const conflict = findFamilyConflict(
      'Shared',
      { kind: 'external', url: 'https://elsewhere.test/x.css' },
      { projectFonts, themeFonts },
    );
    expect(conflict?.sources).toEqual([
      { kind: 'external', url: 'https://kit.example.test/abc.css' },
      { kind: 'asset', path: 'assets/fonts/Shared.woff2' },
    ]);
  });

  it("finds a family of the theme's", () => {
    expect(
      findFamilyConflict('Theme Gothic', asset, { projectFonts, themeFonts }),
    ).toEqual({ family: 'Theme Gothic', sources: [], theme: true });
  });
});
