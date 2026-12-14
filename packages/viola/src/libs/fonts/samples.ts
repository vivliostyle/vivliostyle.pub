import { type CodePointRanges, coversText } from './file/cmap';

const LATIN_SAMPLE = 'The quick brown fox jumps over the lazy dog 0123456789';

// The first is shown if the font has its kanji, the second if it has kana only
const JAPANESE_SAMPLES = [
  '吾輩は猫である。名前はまだ無い。',
  'いろはにほへと ちりぬるを わかよたれそ',
];

const FALLBACK_LENGTH = 24;
// Private use characters stay: an icon font has nothing else
const INVISIBLE = /[\p{Cc}\p{Cf}\p{Cs}\p{Cn}\p{Z}]/u;

/**
 * The sample texts a font can show in full: a Latin and a Japanese one, or,
 * for a font that has neither, the first characters it has.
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

const UNICODE_RANGE = /^u\+([0-9a-f?]{1,6})(?:-([0-9a-f]{1,6}))?$/i;
const MAX_CODE_POINT = 0x10ffff;

/**
 * Reads the value of `unicode-range`. `undefined` for a value CSS would drop,
 * which leaves the face every character.
 */
export function parseUnicodeRange(value: string): CodePointRanges | undefined {
  const ranges: [number, number][] = [];
  for (const token of value.split(',')) {
    const match = token.trim().match(UNICODE_RANGE);
    if (!match) {
      return;
    }
    const [, first, last] = match;
    if (first.includes('?') && (last || /\?[^?]/.test(first))) {
      return;
    }
    const start = Number.parseInt(first.replace(/\?/g, '0'), 16);
    const end = Number.parseInt(last ?? first.replace(/\?/g, 'f'), 16);
    if (start > end || start > MAX_CODE_POINT) {
      return;
    }
    ranges.push([start, Math.min(end, MAX_CODE_POINT)]);
  }
  return ranges.sort((a, b) => a[0] - b[0]);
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
