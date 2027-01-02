import { describe, expect, it } from 'vitest';

import { pickCatalogSample, pickFaceSamples, pickFontSamples } from './samples';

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

  it('shows the samples of the sets a font without either has', () => {
    expect(
      pickFontSamples([
        [0x3400, 0x4dbf],
        [0x4e00, 0x9fff],
      ]),
    ).toEqual(['春夏秋冬 花鳥風月']);
    expect(
      pickFontSamples([
        [0x0030, 0x0039],
        [0xff10, 0xff19],
        [0xff21, 0xff3a],
        [0xff41, 0xff5a],
      ]),
    ).toEqual(['0123456789 ＡＢＣａｂｃ１２３']);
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

describe('pickFaceSamples', () => {
  it('shows what the range of a face has', () => {
    expect(pickFaceSamples('U+3041-30FF')).toEqual([
      'いろはにほへと ちりぬるを わかよたれそ',
    ]);
    expect(pickFaceSamples('U+2E80-2FDF, U+4E00-9FFF')).toEqual([
      '春夏秋冬 花鳥風月',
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
