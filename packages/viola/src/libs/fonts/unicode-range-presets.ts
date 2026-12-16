import type { CodePointRanges } from './file/cmap';
import {
  containsRanges,
  intersectRanges,
  subtractRanges,
  unionRanges,
} from './unicode-range';

export type UnicodeRangePresetId =
  | 'latin'
  | 'digits'
  | 'kana'
  | 'kanji'
  | 'cjk-punctuation'
  | 'fullwidth-alphanumerics';

export interface UnicodeRangePreset {
  id: UnicodeRangePresetId;
  ranges: CodePointRanges;
}

/**
 * The sets of characters a composite font is commonly split by. They do not
 * overlap, so that turning one off never takes characters from another; the
 * digits are a set of their own for the same reason. General punctuation,
 * such as quotes and dashes, is in none: Latin and Japanese text share it,
 * and which font should have it depends on the book.
 */
export const UNICODE_RANGE_PRESETS: readonly UnicodeRangePreset[] = [
  {
    id: 'latin',
    ranges: [
      [0x0020, 0x002f],
      [0x003a, 0x007e],
      // Latin-1 Supplement, Latin Extended-A and -B, IPA, modifiers and combining marks
      [0x00a0, 0x036f],
      [0x1e00, 0x1eff],
    ],
  },
  { id: 'digits', ranges: [[0x0030, 0x0039]] },
  {
    id: 'kana',
    ranges: [
      [0x3041, 0x3096],
      [0x3099, 0x30fa],
      // ・ is punctuation
      [0x30fc, 0x30ff],
      [0x31f0, 0x31ff],
      [0xff66, 0xff9f],
      // Kana Supplement, Kana Extended-A and Small Kana Extension
      [0x1b000, 0x1b16f],
    ],
  },
  {
    id: 'kanji',
    ranges: [
      // Radicals
      [0x2e80, 0x2fdf],
      // 々〆〇
      [0x3005, 0x3007],
      // 〻
      [0x303b, 0x303b],
      [0x3400, 0x4dbf],
      [0x4e00, 0x9fff],
      [0xf900, 0xfaff],
      // Supplementary and Tertiary Ideographic Planes
      [0x20000, 0x3ffff],
    ],
  },
  {
    id: 'cjk-punctuation',
    ranges: [
      [0x3000, 0x3004],
      [0x3008, 0x303a],
      [0x303c, 0x303f],
      [0x30fb, 0x30fb],
      // Vertical forms
      [0xfe10, 0xfe1f],
      [0xfe30, 0xfe4f],
      [0xff01, 0xff0f],
      [0xff1a, 0xff20],
      [0xff3b, 0xff40],
      [0xff5b, 0xff65],
    ],
  },
  {
    id: 'fullwidth-alphanumerics',
    ranges: [
      [0xff10, 0xff19],
      [0xff21, 0xff3a],
      [0xff41, 0xff5a],
    ],
  },
];

export type PresetState = 'all' | 'some' | 'none';

export function presetState(
  ranges: CodePointRanges,
  preset: UnicodeRangePreset,
): PresetState {
  if (containsRanges(ranges, preset.ranges)) {
    return 'all';
  }
  return intersectRanges(ranges, preset.ranges).length > 0 ? 'some' : 'none';
}

export function togglePreset(
  ranges: CodePointRanges,
  preset: UnicodeRangePreset,
  on: boolean,
): CodePointRanges {
  return on
    ? unionRanges(ranges, preset.ranges)
    : subtractRanges(ranges, preset.ranges);
}

/**
 * Splits ranges into the presets they have in full and the code points
 * left, which no preset names.
 */
export function describeRanges(
  ranges: CodePointRanges,
  presets: readonly UnicodeRangePreset[] = UNICODE_RANGE_PRESETS,
): { presets: UnicodeRangePresetId[]; rest: CodePointRanges } {
  const contained = presets.filter((it) => containsRanges(ranges, it.ranges));
  return {
    presets: contained.map((it) => it.id),
    rest: subtractRanges(
      ranges,
      unionRanges(...contained.map((it) => it.ranges)),
    ),
  };
}
