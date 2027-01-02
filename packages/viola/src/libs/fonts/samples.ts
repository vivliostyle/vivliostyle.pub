import { subsetOfLanguage } from './catalog-search';
import { type CodePointRanges, coversText } from './file/cmap';

export interface FontSample {
  text: string;
  /** The language to mark the text up with, which chooses the shapes of Han characters. */
  lang?: string;
}

const LATIN_SAMPLE: FontSample = {
  text: 'The quick brown fox jumps over the lazy dog 0123456789',
  lang: 'en',
};

/**
 * The samples of each script but Latin, by the subset names of the catalog.
 * The first that a font has in full is shown.
 */
const SCRIPT_SAMPLES: Readonly<Record<string, readonly FontSample[]>> = {
  // The second is for a font that has kana only
  japanese: [
    { text: '吾輩は猫である。名前はまだ無い。', lang: 'ja' },
    { text: 'いろはにほへと ちりぬるを わかよたれそ', lang: 'ja' },
  ],
  'chinese-simplified': [
    { text: '人人生而自由，在尊严和权利上一律平等。', lang: 'zh-Hans' },
  ],
  'chinese-traditional': [
    { text: '人人生而自由，在尊嚴和權利上一律平等。', lang: 'zh-Hant' },
  ],
  'chinese-hongkong': [
    { text: '人人生而自由，在尊嚴和權利上一律平等。', lang: 'zh-HK' },
  ],
  korean: [{ text: '다람쥐 헌 쳇바퀴에 타고파', lang: 'ko' }],
  cyrillic: [
    { text: 'Съешь же ещё этих мягких французских булок', lang: 'ru' },
  ],
  greek: [{ text: 'Ξεσκεπάζω την ψυχοφθόρα βδελυγμία', lang: 'el' }],
  vietnamese: [
    {
      text: 'Tất cả mọi người sinh ra đều được tự do và bình đẳng',
      lang: 'vi',
    },
  ],
  arabic: [
    { text: 'يولد جميع الناس أحرارا متساوين في الكرامة والحقوق', lang: 'ar' },
  ],
  hebrew: [{ text: 'כל בני האדם נולדו בני חורין ושווים בערכם', lang: 'he' }],
  devanagari: [{ text: 'सभी मनुष्य जन्म से स्वतंत्र और समान हैं', lang: 'hi' }],
  thai: [{ text: 'มนุษย์ทั้งหลายเกิดมามีอิสระและเสมอภาคกัน', lang: 'th' }],
};

/**
 * Shown together, of those a font has in full, when it has neither the
 * sample of the book's language nor the Latin one: a part of a composite font
 * often has only one set.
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
const JAPANESE_COMPOSITE_SAMPLE =
  '「吾輩は猫である」Typeset in 2026 ― ＡＢＣ１２３、カナ…';

const FALLBACK_LENGTH = 24;
// Private use characters stay: an icon font has nothing else
const INVISIBLE = /[\p{Cc}\p{Cf}\p{Cs}\p{Cn}\p{Z}]/u;

/** The name of the language in itself, for a script without a sample of its own. */
function nameInItself(language: string): string | undefined {
  try {
    // Without its data, the name would come in the browser's own language
    if (Intl.DisplayNames.supportedLocalesOf(language).length === 0) {
      return;
    }
    return new Intl.DisplayNames(language, {
      type: 'language',
      fallback: 'none',
    }).of(language);
  } catch {
    return;
  }
}

/** The samples of a book's language, best first; none for a language in Latin script. */
function samplesOfLanguage(language: string): readonly FontSample[] {
  const subset = subsetOfLanguage(language);
  if (!subset || subset === 'latin') {
    return [];
  }
  const samples = SCRIPT_SAMPLES[subset];
  if (samples) {
    return samples;
  }
  const name = nameInItself(language);
  return name && !/\p{Script=Latin}/u.test(name)
    ? [{ text: name, lang: language }]
    : [];
}

function firstCharacters(codePoints: CodePointRanges): string {
  let text = '';
  let count = 0;
  for (const [start, end] of codePoints) {
    for (let c = start; c <= end && count < FALLBACK_LENGTH; c++) {
      const char = String.fromCodePoint(c);
      if (INVISIBLE.test(char)) continue;
      text += char;
      count++;
    }
    if (count >= FALLBACK_LENGTH) break;
  }
  return text;
}

/**
 * The samples to show a font by in a book in `language`, a BCP 47 tag: that
 * of the language, then the Latin one, of those the font has in full. A font
 * that has neither shows what else it has, or else its first characters.
 * Without `codePoints`, when nothing tells what the font has, both are shown.
 */
export function pickFontSamples(
  codePoints: CodePointRanges | undefined,
  language: string,
): FontSample[] {
  const ofLanguage = samplesOfLanguage(language);
  if (!codePoints) {
    return [...ofLanguage.slice(0, 1), LATIN_SAMPLE];
  }
  const covered = ({ text }: FontSample) => coversText(codePoints, text);
  const samples = [ofLanguage.find(covered), LATIN_SAMPLE].filter(
    (it) => it !== undefined && covered(it),
  ) as FontSample[];
  if (samples.length > 0) {
    return samples;
  }
  const japanese = SCRIPT_SAMPLES.japanese.find(covered);
  if (japanese) {
    return [japanese];
  }
  const sets = SET_SAMPLES.filter((text) => coversText(codePoints, text));
  const other = Object.values(SCRIPT_SAMPLES).flat().find(covered);
  const rest = [
    ...(sets.length > 0 ? [{ text: sets.join(' '), lang: 'ja' }] : []),
    ...(other ? [other] : []),
  ];
  if (rest.length > 0) {
    return rest;
  }
  const text = firstCharacters(codePoints);
  return text ? [{ text }] : [];
}

/**
 * The sample of a family of a catalog, which is known only by the subsets it
 * lists. `subset` is the one looked for.
 */
export function pickCatalogSample(
  { family, subsets }: { family: string; subsets: readonly string[] },
  subset: string | undefined,
): FontSample {
  const wanted =
    subset && subsets.includes(subset)
      ? SCRIPT_SAMPLES[subset]?.[0]
      : undefined;
  if (wanted) {
    return wanted;
  }
  if (subsets.includes('latin')) {
    return LATIN_SAMPLE;
  }
  const other = Object.keys(SCRIPT_SAMPLES).find((it) => subsets.includes(it));
  return other ? SCRIPT_SAMPLES[other][0] : { text: family };
}

/** The text a composite font is first shown by, which mixes the characters of its parts. */
export function compositeSampleOf(language: string): FontSample {
  const [sample] = samplesOfLanguage(language);
  if (sample?.lang === 'ja') {
    return { text: JAPANESE_COMPOSITE_SAMPLE, lang: 'ja' };
  }
  return {
    text: [sample?.text, 'Typeset in 2026 — “quoted”, (1234)…']
      .filter(Boolean)
      .join(' '),
    lang: sample?.lang ?? LATIN_SAMPLE.lang,
  };
}
