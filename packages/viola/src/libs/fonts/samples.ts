import { type CodePointRanges, coversText } from './file/cmap';
import { parseUnicodeRange } from './unicode-range';

const LATIN_SAMPLE = 'The quick brown fox jumps over the lazy dog 0123456789';

// The first is shown if the font has its kanji, the second if it has kana only
const JAPANESE_SAMPLES = [
  '吾輩は猫である。名前はまだ無い。',
  'いろはにほへと ちりぬるを わかよたれそ',
];

/**
 * Shown together, of those a font has in full, when it has neither the Latin
 * nor a Japanese sample: a part of a composite font often has only one set.
 */
const SET_SAMPLES = [
  'The quick brown fox jumps over the lazy dog',
  '0123456789',
  '春夏秋冬 花鳥風月',
  'いろはにほへと',
  'ＡＢＣａｂｃ１２３',
  '「」『』（）、。・',
];

/**
 * Text of every set a Japanese composite font is commonly split by, and some
 * punctuation that is in none of them.
 */
export const COMPOSITE_SAMPLE =
  '「吾輩は猫である」Typeset in 2026 ― ＡＢＣ１２３、カナ…';

const FALLBACK_LENGTH = 24;
// Private use characters stay: an icon font has nothing else
const INVISIBLE = /[\p{Cc}\p{Cf}\p{Cs}\p{Cn}\p{Z}]/u;

/**
 * The sample texts a font can show in full: a Latin and a Japanese one, or,
 * for a font that has neither, those of the sets it has, or else the first
 * characters it has.
 */
export function pickFontSamples(codePoints: CodePointRanges): string[] {
  const samples: string[] = [];
  if (coversText(codePoints, LATIN_SAMPLE)) {
    samples.push(LATIN_SAMPLE);
  }
  const japanese = JAPANESE_SAMPLES.find((text) =>
    coversText(codePoints, text),
  );
  if (japanese) {
    samples.push(japanese);
  }
  if (samples.length > 0) {
    return samples;
  }
  const sets = SET_SAMPLES.filter((text) => coversText(codePoints, text));
  if (sets.length > 0) {
    return [sets.join(' ')];
  }
  let fallback = '';
  let count = 0;
  for (const [start, end] of codePoints) {
    for (let c = start; c <= end && count < FALLBACK_LENGTH; c++) {
      const char = String.fromCodePoint(c);
      if (INVISIBLE.test(char)) continue;
      fallback += char;
      count++;
    }
    if (count >= FALLBACK_LENGTH) break;
  }
  return fallback ? [fallback] : [];
}

/**
 * The samples for a face of a stylesheet, whose characters are known only by
 * its `unicode-range`: a face without one shows the Latin and the Japanese
 * sample whether it has them or not.
 */
export function pickFaceSamples(unicodeRange: string | undefined): string[] {
  const ranges =
    unicodeRange === undefined ? undefined : parseUnicodeRange(unicodeRange);
  return ranges ? pickFontSamples(ranges) : [LATIN_SAMPLE, JAPANESE_SAMPLES[0]];
}

/**
 * The sample of a family of a catalog, which is known only by the subsets it
 * lists.
 */
export function pickCatalogSample({
  family,
  subsets,
}: {
  family: string;
  subsets: readonly string[];
}): string {
  if (subsets.includes('japanese')) {
    return JAPANESE_SAMPLES[0];
  }
  return subsets.includes('latin') ? LATIN_SAMPLE : family;
}
