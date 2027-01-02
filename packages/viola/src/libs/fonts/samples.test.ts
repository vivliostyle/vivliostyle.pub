import { describe, expect, it } from 'vitest';

import type { CodePointRanges } from './file/cmap';
import {
  compositeSampleOf,
  pickCatalogSample,
  pickFontSamples,
} from './samples';

const LATIN: CodePointRanges = [[0x20, 0x7e]];
const JAPANESE: CodePointRanges = [
  [0x3002, 0x3002],
  [0x3041, 0x30ff],
  [0x4e00, 0x9fff],
];
const CYRILLIC: CodePointRanges = [[0x400, 0x4ff]];

const texts = (codePoints: CodePointRanges | undefined, language: string) =>
  pickFontSamples(codePoints, language).map((it) => it.text);

describe('pickFontSamples', () => {
  it("shows the sample of the book's language, then the Latin one", () => {
    const font = [...LATIN, ...CYRILLIC, ...JAPANESE];
    expect(texts(font, 'ja')).toEqual([
      '吾輩は猫である。名前はまだ無い。',
      expect.stringMatching(/^The quick brown fox/),
    ]);
    expect(texts(font, 'ru')).toEqual([
      expect.stringMatching(/^Съешь/),
      expect.stringMatching(/^The quick brown fox/),
    ]);
    expect(texts(font, 'en')).toEqual([
      expect.stringMatching(/^The quick brown fox/),
    ]);
  });

  it('leaves out the language the font does not have', () => {
    for (const language of ['ja', 'ko', 'zh-Hans', 'ru', 'th']) {
      expect(texts(LATIN, language), language).toEqual([
        expect.stringMatching(/^The quick brown fox/),
      ]);
    }
  });

  it('tells the Chinese of the book by its script and region', () => {
    const langOf = (language: string) =>
      pickFontSamples(undefined, language)[0].lang;
    expect(langOf('zh')).toBe('zh-Hans');
    expect(langOf('zh-TW')).toBe('zh-Hant');
    expect(langOf('zh-HK')).toBe('zh-HK');
  });

  it('falls back to kana for a font without kanji', () => {
    expect(texts([[0x3041, 0x30ff]], 'ja')).toEqual([
      'いろはにほへと ちりぬるを わかよたれそ',
    ]);
  });

  it('shows only the language and Latin for a font nothing is known of', () => {
    expect(texts(undefined, 'ja')).toEqual([
      '吾輩は猫である。名前はまだ無い。',
      expect.stringMatching(/^The quick brown fox/),
    ]);
    expect(texts(undefined, 'en')).toHaveLength(1);
    expect(texts(undefined, 'not a tag')).toHaveLength(1);
  });

  it('shows only Latin in a book of no known script', () => {
    expect(pickFontSamples(undefined, 'mul').map((it) => it.lang)).toEqual([
      'en',
    ]);
  });

  it('shows the name of a language whose script has no sample', () => {
    expect(pickFontSamples(undefined, 'ka')[0]).toEqual({
      text: 'ქართული',
      lang: 'ka',
    });
  });

  it('shows Latin alone for a language the browser has no data of', () => {
    expect(Intl.DisplayNames.supportedLocalesOf('dv')).toEqual([]);
    expect(texts(undefined, 'dv')).toEqual([
      expect.stringMatching(/^The quick brown fox/),
    ]);
  });

  it('shows what else a font without either has', () => {
    expect(texts(JAPANESE, 'en')).toEqual(['吾輩は猫である。名前はまだ無い。']);
    expect(texts(CYRILLIC, 'ja')).toEqual([expect.stringMatching(/^Съешь/)]);
  });

  it('shows the samples of the sets a font without either has', () => {
    expect(
      texts(
        [
          [0x3400, 0x4dbf],
          [0x4e00, 0x9fff],
        ],
        'ja',
      ),
    ).toEqual(['春夏秋冬 花鳥風月']);
    expect(
      texts(
        [
          [0x0030, 0x0039],
          [0xff10, 0xff19],
          [0xff21, 0xff3a],
          [0xff41, 0xff5a],
        ],
        'ja',
      ),
    ).toEqual(['0123456789 ＡＢＣａｂｃ１２３']);
  });

  it('shows the first characters of a font that has none of the samples, unassigned and invisible ones left out', () => {
    expect(
      pickFontSamples(
        [
          [0x0, 0x20],
          [0x378, 0x378],
          [0x391, 0x393],
          [0xe000, 0xe001],
        ],
        'ja',
      ),
    ).toEqual([{ text: 'ΑΒΓ\ue000\ue001' }]);
    expect(pickFontSamples([], 'ja')).toEqual([]);
  });
});

describe('pickCatalogSample', () => {
  const sample = (subsets: string[], subset?: string) =>
    pickCatalogSample({ family: 'Example', subsets }, subset).text;

  it('shows the text of the subset looked for, if the family has it', () => {
    expect(sample(['japanese', 'latin'], 'japanese')).toMatch(/吾輩/);
    expect(sample(['japanese', 'latin'], 'latin')).toMatch(/quick brown fox/);
    expect(sample(['latin', 'latin-ext'], 'japanese')).toMatch(
      /quick brown fox/,
    );
  });

  it('shows what else the family is for, or else its name', () => {
    expect(sample(['korean'], 'japanese')).toMatch(/다람쥐/);
    expect(sample(['tangut'], 'japanese')).toBe('Example');
  });
});

describe('compositeSampleOf', () => {
  it("mixes the characters of the book's language with Latin ones", () => {
    expect(compositeSampleOf('ja').text).toMatch(/猫.*Typeset.*カナ/);
    expect(compositeSampleOf('ko').text).toMatch(/다람쥐.*Typeset/);
    expect(compositeSampleOf('en').text).toMatch(/^Typeset/);
  });
});
