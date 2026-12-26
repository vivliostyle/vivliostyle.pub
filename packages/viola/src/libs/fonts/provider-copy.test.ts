import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { scanFontCss } from './font-css';
import { readProjectFonts } from './project-fonts';
import { defineCss2Provider } from './provider';
import {
  copyFontFaces,
  providerFaceStylesheetUrl,
  readCopySelection,
} from './provider-copy';
import {
  containsRanges,
  intersectRanges,
  parseUnicodeRange,
  unionRanges,
} from './unicode-range';
import { UNICODE_RANGE_PRESETS } from './unicode-range-presets';

// What fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400&display=swap
// serves to a current Chrome
const notoSansJp = readFileSync(
  new URL('./testdata/noto-sans-jp-400.css', import.meta.url),
  'utf8',
);
const baseUrl =
  'https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400&display=swap';

const presetRanges = (id: string) => {
  const preset = UNICODE_RANGE_PRESETS.find((it) => it.id === id);
  if (!preset) {
    throw new Error(`No preset ${id}`);
  }
  return preset.ranges;
};

const rangesOf = (
  descriptors: Readonly<Record<string, string>> | undefined,
) => {
  const ranges = parseUnicodeRange(descriptors?.['unicode-range'] ?? '');
  if (!ranges) {
    throw new Error('No unicode-range');
  }
  return ranges;
};

describe('copyFontFaces', () => {
  const options = {
    baseUrl,
    family: 'Mix',
    descriptors: { 'font-weight': '700', 'font-style': 'normal' },
  };

  it('copies the rules of a Japanese family that have the selected characters', () => {
    const kana = presetRanges('kana');
    const faces = copyFontFaces(notoSansJp, {
      ...options,
      selection: ['kana'],
    });
    const original = scanFontCss(notoSansJp).faces.filter(
      (face) =>
        intersectRanges(
          parseUnicodeRange(face.descriptors['unicode-range'].value) ?? [],
          kana,
        ).length > 0,
    );
    expect(faces.length).toBe(original.length);
    expect(faces.length).toBeGreaterThan(0);
    expect(faces.length).toBeLessThan(124);
    for (const [i, face] of faces.entries()) {
      expect(face.family).toBe('Mix');
      expect(face.src).toEqual(original[i].src);
      expect(face.descriptors).toMatchObject({
        'font-weight': '700',
        'font-style': 'normal',
        'font-display': 'swap',
      });
      expect(containsRanges(kana, rangesOf(face.descriptors))).toBe(true);
    }
    // Every kana the font has is kept
    const copied = unionRanges(...faces.map((it) => rangesOf(it.descriptors)));
    const offered = intersectRanges(
      unionRanges(
        ...original.map(
          (it) =>
            parseUnicodeRange(it.descriptors['unicode-range'].value) ?? [],
        ),
      ),
      kana,
    );
    expect(copied).toEqual(offered);
  });

  it('keeps every rule and its range for every character', () => {
    const faces = copyFontFaces(notoSansJp, { ...options, selection: 'all' });
    const original = scanFontCss(notoSansJp).faces;
    expect(faces).toHaveLength(original.length);
    expect(rangesOf(faces[0].descriptors)).toEqual(
      parseUnicodeRange(original[0].descriptors['unicode-range'].value),
    );
  });

  it('resolves URLs against the stylesheet and cuts a face without a range', () => {
    const css = `@font-face {
  font-family: "Any";
  font-weight: 100 900;
  src: local("Any"), url(files/any.woff2) format("woff2");
}`;
    expect(
      copyFontFaces(css, {
        ...options,
        baseUrl: 'https://fonts.example.test/css2?family=Any',
        selection: ['digits'],
      }),
    ).toEqual([
      {
        family: 'Mix',
        src: [
          { kind: 'local', name: 'Any' },
          {
            kind: 'url',
            url: 'https://fonts.example.test/files/any.woff2',
            format: 'woff2',
          },
        ],
        descriptors: {
          'font-weight': '700',
          'font-style': 'normal',
          'unicode-range': 'U+0030-0039',
        },
      },
    ]);
  });

  it('copies nothing of a family without the characters', () => {
    const latinOnly = `@font-face{font-family:"L";src:url(l.woff2);unicode-range:U+0-FF}`;
    expect(
      copyFontFaces(latinOnly, { ...options, selection: ['kanji'] }),
    ).toEqual([]);
  });
});

describe('providerFaceStylesheetUrl', () => {
  const provider = defineCss2Provider({
    id: 'example',
    name: 'Example Fonts',
    stylesheetUrl: 'https://fonts.example.test/css2',
    fontOrigins: ['https://files.example.test'],
    features: {
      variableAxes: true,
      textSubset: true,
      unicodeRangeSubsets: true,
    },
  });

  it('asks for the face alone, as its @import asks for it', () => {
    const url = provider.buildStylesheetUrl({
      families: [
        { family: 'Noto Sans JP', axes: ['wght'], tuples: [[400], [700]] },
        { family: 'Roboto', axes: [], tuples: [] },
      ],
      display: 'swap',
    });
    const { fonts } = readProjectFonts(
      [{ path: 'fonts.css', css: `@import url("${url}");` }],
      {
        providers: [provider],
        entryContext: '',
      },
    );
    const [regular, bold] = fonts[0].faces;
    expect(providerFaceStylesheetUrl(bold, provider)).toBe(
      'https://fonts.example.test/css2?family=Noto+Sans+JP:wght@700&display=swap',
    );
    expect(regular.tuple).toEqual([400]);
    expect(providerFaceStylesheetUrl(fonts[1].faces[0], provider)).toBe(
      'https://fonts.example.test/css2?family=Roboto&display=swap',
    );
  });
});

describe('readCopySelection', () => {
  it('reads every character or presets', () => {
    expect(readCopySelection(['all'])).toBe('all');
    expect(readCopySelection(['kana', 'kanji'])).toEqual(['kana', 'kanji']);
    expect(readCopySelection(['kana', 'nope'])).toBeUndefined();
    expect(readCopySelection(['kana', 'kana'])).toBeUndefined();
    expect(readCopySelection(['all', 'kana'])).toBeUndefined();
    expect(readCopySelection([])).toBeUndefined();
  });
});
