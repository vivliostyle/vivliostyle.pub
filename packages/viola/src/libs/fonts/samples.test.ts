import { describe, expect, it } from 'vitest';

import {
  parseUnicodeRange,
  pickCatalogSample,
  pickFaceSamples,
  pickFontSamples,
} from './samples';

describe('pickFontSamples', () => {
  it('shows the samples the font has every character of', () => {
    const latin = pickFontSamples([[0x20, 0x7e]]);
    expect(latin).toHaveLength(1);
    expect(latin[0]).toMatch(/^The quick brown fox/);

    const japanese = pickFontSamples([
      [0x20, 0x7e],
      [0x3002, 0x3002],
      [0x3041, 0x30ff],
      [0x4e00, 0x9fff],
    ]);
    expect(japanese).toHaveLength(2);
    expect(japanese[1]).toBe('吾輩は猫である。名前はまだ無い。');
  });

  it('falls back to kana for a font without kanji', () => {
    expect(pickFontSamples([[0x3041, 0x30ff]])).toEqual([
      'いろはにほへと ちりぬるを わかよたれそ',
    ]);
  });

  it('shows the first characters of a font that has neither, unassigned and invisible ones left out', () => {
    expect(
      pickFontSamples([
        [0x0, 0x20],
        [0x378, 0x378],
        [0x391, 0x393],
        [0xe000, 0xe001],
      ]),
    ).toEqual(['ΑΒΓ\ue000\ue001']);
    expect(pickFontSamples([])).toEqual([]);
  });
});

describe('parseUnicodeRange', () => {
  it('reads single code points, ranges and wildcards', () => {
    expect(parseUnicodeRange('U+0-7F, u+3000-303f,U+4??, U+E000')).toEqual([
      [0x0, 0x7f],
      [0x400, 0x4ff],
      [0x3000, 0x303f],
      [0xe000, 0xe000],
    ]);
  });

  it('drops a value CSS would drop', () => {
    expect(parseUnicodeRange('U+0-7F, latin')).toBeUndefined();
    expect(parseUnicodeRange('U+7F-0')).toBeUndefined();
    expect(parseUnicodeRange('U+4?0')).toBeUndefined();
    expect(parseUnicodeRange('U+4?-50')).toBeUndefined();
  });
});

describe('pickFaceSamples', () => {
  it('shows what the range of a face has', () => {
    expect(pickFaceSamples('U+3041-30FF')).toEqual([
      'いろはにほへと ちりぬるを わかよたれそ',
    ]);
  });

  it('shows both samples for a face without a range', () => {
    expect(pickFaceSamples(undefined)).toHaveLength(2);
    expect(pickFaceSamples('nonsense')).toHaveLength(2);
  });
});

describe('pickCatalogSample', () => {
  it('shows the text of the script the family is for', () => {
    const sample = (subsets: string[]) =>
      pickCatalogSample({ family: 'Example', subsets });
    expect(sample(['japanese', 'latin'])).toMatch(/吾輩/);
    expect(sample(['latin', 'latin-ext'])).toMatch(/quick brown fox/);
    expect(sample(['tangut'])).toBe('Example');
  });
});
