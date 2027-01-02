import { describe, expect, it } from 'vitest';

import {
  FontAssetUrlError,
  fontAssetUrl,
  fontFaceFromMetadata,
  fontFamilyOfMetadata,
  localizedFontFamilyOfMetadata,
} from './face-from-metadata';
import type { FontAxis, FontMetadata } from './file/metadata';
import { NAME_ID } from './file/names';
import { addFontFace, scanFontCss } from './font-css';
import { readProjectFonts } from './project-fonts';

function metadata(overrides: Partial<FontMetadata> = {}): FontMetadata {
  return {
    format: 'woff2',
    outlines: 'truetype',
    fileSize: 1000,
    names: [
      { id: NAME_ID.family, language: 'en-US', value: 'Test Sans Bold' },
      { id: NAME_ID.typographicFamily, language: 'en-US', value: 'Test Sans' },
    ],
    weight: 700,
    width: 5,
    italic: false,
    axes: [],
    codePoints: [],
    coverage: [],
    ...overrides,
  };
}

const axis = (tag: string, min: number, max: number): FontAxis => ({
  tag,
  min,
  default: min,
  max,
  nameId: 256,
});

const place = {
  assetPath: 'assets/fonts/TestSans-Bold.woff2',
  stylesheetPath: 'fonts.css',
  entryContext: '',
};

describe('localizedFontFamilyOfMetadata', () => {
  const names = [
    { id: NAME_ID.family, language: 'en-US', value: 'Test Sans' },
    { id: NAME_ID.family, language: 'ja', value: 'テスト' },
  ];

  it('gives the name in the language asked for beside the one CSS uses', () => {
    expect(fontFamilyOfMetadata({ names })).toBe('Test Sans');
    expect(localizedFontFamilyOfMetadata({ names }, ['ja'])).toBe('テスト');
  });

  it('gives nothing when that is the name CSS uses', () => {
    expect(localizedFontFamilyOfMetadata({ names }, ['en'])).toBeUndefined();
    expect(localizedFontFamilyOfMetadata({ names }, ['fr'])).toBeUndefined();
    expect(
      localizedFontFamilyOfMetadata({ names: [names[1]] }, ['ja']),
    ).toBeUndefined();
  });
});

describe('fontFamilyOfMetadata', () => {
  it('prefers the typographic family to the legacy one', () => {
    expect(fontFamilyOfMetadata(metadata())).toBe('Test Sans');
  });

  it('falls back to the legacy family', () => {
    expect(
      fontFamilyOfMetadata(
        metadata({
          names: [{ id: NAME_ID.family, language: 'en-US', value: 'Old Sans' }],
        }),
      ),
    ).toBe('Old Sans');
  });

  it('takes the English name over one in another language', () => {
    expect(
      fontFamilyOfMetadata(
        metadata({
          names: [
            { id: NAME_ID.typographicFamily, language: 'ja', value: 'テスト' },
            {
              id: NAME_ID.typographicFamily,
              language: 'en-US',
              value: 'Test Mincho',
            },
          ],
        }),
      ),
    ).toBe('Test Mincho');
  });

  it('is undefined for a font without a family name', () => {
    expect(fontFamilyOfMetadata(metadata({ names: [] }))).toBeUndefined();
  });
});

describe('fontFaceFromMetadata', () => {
  it('describes a static face by the weight it declares', () => {
    expect(fontFaceFromMetadata(metadata(), place)).toEqual({
      family: 'Test Sans',
      src: [
        {
          kind: 'url',
          url: 'assets/fonts/TestSans-Bold.woff2',
          format: 'woff2',
        },
      ],
      descriptors: { 'font-weight': '700' },
    });
  });

  it('describes an italic face', () => {
    expect(
      fontFaceFromMetadata(metadata({ italic: true, weight: 400 }), place)
        .descriptors,
    ).toEqual({ 'font-weight': '400', 'font-style': 'italic' });
  });

  it('gives a condensed face the width of its class', () => {
    expect(
      fontFaceFromMetadata(metadata({ width: 3 }), place).descriptors,
    ).toEqual({ 'font-weight': '700', 'font-stretch': '75%' });
  });

  it('gives a variable font the ranges of its axes', () => {
    const variable = metadata({
      axes: [
        axis('wght', 100, 900),
        axis('wdth', 75, 125),
        axis('slnt', -12, 0),
      ],
    });
    expect(fontFaceFromMetadata(variable, place).descriptors).toEqual({
      'font-weight': '100 900',
      'font-style': 'oblique 0deg 12deg',
      'font-stretch': '75% 125%',
    });
  });

  it('keeps fractional axis values short', () => {
    const variable = metadata({ axes: [axis('wght', 100.5, 899.999)] });
    expect(fontFaceFromMetadata(variable, place).descriptors).toEqual({
      'font-weight': '100.5 900',
    });
  });

  it('leaves out a weight given in hundreds, which CSS would read as another', () => {
    expect(
      fontFaceFromMetadata(metadata({ weight: 7 }), place).descriptors,
    ).toEqual({});
  });

  it('names the format of the file, whatever its extension', () => {
    const face = fontFaceFromMetadata(metadata({ format: 'otf' }), {
      ...place,
      assetPath: 'assets/fonts/TestSans.ttf',
    });
    expect(face.src).toEqual([
      { kind: 'url', url: 'assets/fonts/TestSans.ttf', format: 'opentype' },
    ]);
  });

  it('takes the family it is given', () => {
    expect(
      fontFaceFromMetadata(metadata(), { ...place, family: '  My Sans ' })
        .family,
    ).toBe('My Sans');
  });

  it('falls back to the name of the file for a font without a family name', () => {
    expect(fontFaceFromMetadata(metadata({ names: [] }), place).family).toBe(
      'TestSans-Bold',
    );
  });

  it('writes a rule that reads back as a face of the file', () => {
    const css = addFontFace(
      '',
      fontFaceFromMetadata(metadata(), {
        ...place,
        assetPath: 'drafts/assets/fonts/TestSans-Bold.woff2',
        entryContext: 'drafts',
      }),
    );
    expect(scanFontCss(css).faces[0].src).toEqual([
      {
        kind: 'url',
        url: 'assets/fonts/TestSans-Bold.woff2',
        format: 'woff2',
      },
    ]);
    const { fonts } = readProjectFonts([{ path: 'fonts.css', css }], {
      providers: [],
      entryContext: 'drafts',
    });
    expect(fonts[0].faces[0].source).toEqual({
      kind: 'asset',
      path: 'drafts/assets/fonts/TestSans-Bold.woff2',
    });
  });
});

describe('fontAssetUrl', () => {
  it('names a file relative to the root the files of entryContext are served at', () => {
    expect(
      fontAssetUrl({
        assetPath: 'drafts/assets/fonts/A.woff2',
        stylesheetPath: 'fonts.css',
        entryContext: 'drafts',
      }),
    ).toBe('assets/fonts/A.woff2');
  });

  it('names a file from a stylesheet in a folder', () => {
    expect(
      fontAssetUrl({
        assetPath: 'assets/fonts/A.woff2',
        stylesheetPath: 'styles/fonts.css',
        entryContext: '',
      }),
    ).toBe('../assets/fonts/A.woff2');
  });

  it('escapes what a URL cannot hold as it is', () => {
    expect(
      fontAssetUrl({
        assetPath: 'assets/フォント/A B#1.woff2',
        stylesheetPath: 'fonts.css',
        entryContext: '',
      }),
    ).toBe('assets/%E3%83%95%E3%82%A9%E3%83%B3%E3%83%88/A%20B%231.woff2');
  });

  it('refuses a file outside entryContext, which the publication does not serve', () => {
    expect(() =>
      fontAssetUrl({
        assetPath: 'assets/fonts/A.woff2',
        stylesheetPath: 'fonts.css',
        entryContext: 'drafts',
      }),
    ).toThrow(FontAssetUrlError);
  });
});
