import { describe, expect, it } from 'vitest';

import type { FontCatalogFamily } from './catalog';
import {
  type CatalogSelection,
  defaultCatalogSelection,
  previewFaceOf,
  sameSelection,
  sampleCss2Family,
  sampleFacesOf,
  selectionFromCss2Family,
  selectionToCss2Family,
} from './catalog-selection';
import { buildCss2Url, parseCss2Url } from './css2';

const ENDPOINT = 'https://fonts.example.test/css2';

const lato: FontCatalogFamily = {
  family: 'Lato',
  category: 'sans-serif',
  subsets: ['latin'],
  weights: { normal: [100, 300, 400, 700, 900], italic: [100, 300, 400, 700] },
};

const roboto: FontCatalogFamily = {
  family: 'Roboto',
  category: 'sans-serif',
  subsets: ['latin'],
  weights: { normal: [400], italic: [400] },
  axes: [
    { tag: 'GRAD', min: -50, max: 200 },
    { tag: 'wdth', min: 75, max: 100 },
    { tag: 'wght', min: 100, max: 900 },
  ],
};

const molle: FontCatalogFamily = {
  family: 'Molle',
  category: 'handwriting',
  subsets: ['latin'],
  weights: { normal: [], italic: [400] },
};

const url = (family: string, selection: CatalogSelection) =>
  buildCss2Url(ENDPOINT, {
    families: [selectionToCss2Family(family, selection)],
  });

describe('defaultCatalogSelection', () => {
  it('chooses the regular face of a static family', () => {
    expect(defaultCatalogSelection(lato)).toEqual({
      kind: 'static',
      faces: [{ weight: 400, style: 'normal' }],
    });
    expect(defaultCatalogSelection(molle)).toEqual({
      kind: 'static',
      faces: [{ weight: 400, style: 'italic' }],
    });
  });

  it('chooses the upright style over the registered axes of a variable family', () => {
    expect(defaultCatalogSelection(roboto)).toEqual({
      kind: 'variable',
      styles: ['normal'],
      axes: [
        { tag: 'wdth', min: 75, max: 100 },
        { tag: 'wght', min: 100, max: 900 },
      ],
    });
  });
});

describe('selectionToCss2Family', () => {
  it('asks for the weights of a static family', () => {
    expect(
      url('Lato', {
        kind: 'static',
        faces: [
          { weight: 700, style: 'normal' },
          { weight: 400, style: 'normal' },
        ],
      }),
    ).toBe(`${ENDPOINT}?family=Lato:wght@400;700`);
    expect(
      url('Lato', {
        kind: 'static',
        faces: [
          { weight: 400, style: 'normal' },
          { weight: 400, style: 'italic' },
        ],
      }),
    ).toBe(`${ENDPOINT}?family=Lato:ital,wght@0,400;1,400`);
  });

  it('asks for the ranges of a variable family in each style', () => {
    expect(
      url('Roboto', {
        kind: 'variable',
        styles: ['normal', 'italic'],
        axes: [
          { tag: 'wght', min: 300, max: 700 },
          { tag: 'wdth', min: 100, max: 100 },
        ],
      }),
    ).toBe(
      `${ENDPOINT}?family=Roboto:ital,wdth,wght@0,100,300..700;1,100,300..700`,
    );
  });
});

describe('selectionFromCss2Family', () => {
  const roundTrip = (
    family: FontCatalogFamily,
    selection: CatalogSelection,
  ) => {
    const request = parseCss2Url(url(family.family, selection), ENDPOINT);
    if (!request) throw new Error('unparsable');
    return selectionFromCss2Family(family, request.families[0]);
  };

  it('reads back what was asked for', () => {
    const lato700: CatalogSelection = {
      kind: 'static',
      faces: [
        { weight: 400, style: 'italic' },
        { weight: 700, style: 'normal' },
      ],
    };
    expect(sameSelection(roundTrip(lato, lato700), lato700)).toBe(true);
    const variable: CatalogSelection = {
      kind: 'variable',
      styles: ['italic'],
      axes: [{ tag: 'wght', min: 200, max: 800 }],
    };
    expect(roundTrip(roboto, variable)).toEqual(variable);
  });

  it('reads a family without tuples as its default face', () => {
    expect(
      selectionFromCss2Family(lato, { family: 'Lato', axes: [], tuples: [] }),
    ).toEqual({ kind: 'static', faces: [{ weight: 400, style: 'normal' }] });
  });

  it('joins the ranges of a variable family and keeps them in its axes', () => {
    expect(
      selectionFromCss2Family(roboto, {
        family: 'Roboto',
        axes: ['ital', 'wght'],
        tuples: [
          [0, 400],
          [1, { min: 50, max: 600 }],
        ],
      }),
    ).toEqual({
      kind: 'variable',
      styles: ['normal', 'italic'],
      axes: [{ tag: 'wght', min: 100, max: 600 }],
    });
  });

  it('takes the weights of a static family within a range', () => {
    expect(
      selectionFromCss2Family(lato, {
        family: 'Lato',
        axes: ['wght'],
        tuples: [[{ min: 300, max: 700 }]],
      }),
    ).toEqual({
      kind: 'static',
      faces: [
        { weight: 300, style: 'normal' },
        { weight: 400, style: 'normal' },
        { weight: 700, style: 'normal' },
      ],
    });
  });
});

describe('samples', () => {
  it('shows each end of the range of weights in each style', () => {
    expect(
      sampleFacesOf({
        kind: 'variable',
        styles: ['normal', 'italic'],
        axes: [{ tag: 'wght', min: 100, max: 900 }],
      }),
    ).toEqual([
      { style: 'normal', axes: { wght: 100 } },
      { style: 'normal', axes: { wght: 900 } },
      { style: 'italic', axes: { wght: 100 } },
      { style: 'italic', axes: { wght: 900 } },
    ]);
  });

  it('asks for the face that stands for a family', () => {
    const ask = (family: FontCatalogFamily) =>
      buildCss2Url(ENDPOINT, {
        families: [sampleCss2Family(family.family, previewFaceOf(family))],
      });
    expect(ask(lato)).toBe(`${ENDPOINT}?family=Lato:wght@400`);
    expect(ask(roboto)).toBe(`${ENDPOINT}?family=Roboto`);
    expect(ask(molle)).toBe(`${ENDPOINT}?family=Molle:ital,wght@1,400`);
    expect(
      ask({ ...roboto, axes: [{ tag: 'wght', min: 500, max: 900 }] }),
    ).toBe(`${ENDPOINT}?family=Roboto:wght@500`);
  });
});
