import { describe, expect, it } from 'vitest';

import { pickFontSamples } from './samples';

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
