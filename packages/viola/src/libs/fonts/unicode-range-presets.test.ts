import { describe, expect, it } from 'vitest';

import { normalizeRanges, unionRanges } from './unicode-range';
import {
  describeRanges,
  presetState,
  togglePreset,
  UNICODE_RANGE_PRESETS,
  type UnicodeRangePresetId,
} from './unicode-range-presets';

const preset = (id: UnicodeRangePresetId) => {
  const found = UNICODE_RANGE_PRESETS.find((it) => it.id === id);
  if (!found) throw new Error(id);
  return found;
};

const has = (id: UnicodeRangePresetId, text: string) =>
  [...text].every((char) => {
    const c = char.codePointAt(0) as number;
    return preset(id).ranges.some(([start, end]) => start <= c && c <= end);
  });

describe('UNICODE_RANGE_PRESETS', () => {
  it('are normalized and do not overlap', () => {
    let seen = 0;
    for (const { ranges } of UNICODE_RANGE_PRESETS) {
      expect(normalizeRanges(ranges)).toEqual(ranges);
      seen += ranges.length;
    }
    const all = unionRanges(...UNICODE_RANGE_PRESETS.map((it) => it.ranges));
    const total = (ranges: readonly (readonly [number, number])[]) =>
      ranges.reduce((sum, [start, end]) => sum + end - start + 1, 0);
    expect(total(all)).toBe(
      UNICODE_RANGE_PRESETS.reduce((sum, it) => sum + total(it.ranges), 0),
    );
    expect(seen).toBeGreaterThan(0);
  });

  it('sort the characters of Japanese text', () => {
    expect(has('latin', 'Vivliostyle, A–Z?')).toBe(false);
    expect(has('latin', 'Vivliostyle, Zürich?')).toBe(true);
    expect(has('digits', '0123456789')).toBe(true);
    expect(has('latin', '0')).toBe(false);
    expect(has('kana', 'ひらがなカタカナーゝヽㇰｱ')).toBe(true);
    expect(has('kanji', '漢字々〆〇𠮷')).toBe(true);
    expect(has('cjk-punctuation', '、。「」『』・（）！？　')).toBe(true);
    expect(has('kana', '・')).toBe(false);
    expect(has('fullwidth-alphanumerics', 'ＡＺａｚ０９')).toBe(true);
  });
});

describe('presetState and togglePreset', () => {
  it('tell whether ranges have a preset and add or take it', () => {
    const kana = preset('kana');
    expect(presetState([], kana)).toBe('none');
    const withKana = togglePreset([[0x20, 0x7e]], kana, true);
    expect(presetState(withKana, kana)).toBe('all');
    expect(presetState([[0x3041, 0x3042]], kana)).toBe('some');
    expect(togglePreset(withKana, kana, false)).toEqual([[0x20, 0x7e]]);
  });
});

describe('describeRanges', () => {
  it('names the presets the ranges have in full, and what is left', () => {
    const ranges = unionRanges(
      preset('kana').ranges,
      preset('digits').ranges,
      [[0x2026, 0x2026]],
      [[0x3041, 0x3041]],
      [[0x4e00, 0x4e00]],
    );
    expect(describeRanges(ranges)).toEqual({
      presets: ['digits', 'kana'],
      rest: [
        [0x2026, 0x2026],
        [0x4e00, 0x4e00],
      ],
    });
  });
});
