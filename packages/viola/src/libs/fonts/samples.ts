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
