import type { FontCatalogFamily } from './catalog';

/**
 * The subsets offered as languages to filter by, with the language or script
 * each stands for. Subsets of symbols, and those extending another, are left
 * out: no book is written in them.
 */
const LANGUAGE_SUBSETS: readonly {
  subset: string;
  /** What to name the subset by. */
  label: { type: 'language' | 'script'; code: string };
  /** Matches a language tag whose likely script is this one. */
  script?: string;
  /** Matches a language tag of this language, whatever its script. */
  language?: string;
  /** Matches a language tag of this region, before the script does. */
  region?: string;
}[] = [
  { subset: 'latin', label: { type: 'script', code: 'Latn' }, script: 'Latn' },
  {
    subset: 'vietnamese',
    label: { type: 'language', code: 'vi' },
    language: 'vi',
  },
  {
    subset: 'cyrillic',
    label: { type: 'script', code: 'Cyrl' },
    script: 'Cyrl',
  },
  { subset: 'greek', label: { type: 'script', code: 'Grek' }, script: 'Grek' },
  {
    subset: 'japanese',
    label: { type: 'language', code: 'ja' },
    script: 'Jpan',
  },
  {
    subset: 'korean',
    label: { type: 'language', code: 'ko' },
    script: 'Kore',
  },
  {
    subset: 'chinese-simplified',
    label: { type: 'language', code: 'zh-Hans' },
    script: 'Hans',
  },
  {
    subset: 'chinese-hongkong',
    label: { type: 'language', code: 'zh-HK' },
    region: 'HK',
  },
  {
    subset: 'chinese-traditional',
    label: { type: 'language', code: 'zh-Hant' },
    script: 'Hant',
  },
  ...(
    [
      ['arabic', 'Arab'],
      ['hebrew', 'Hebr'],
      ['armenian', 'Armn'],
      ['georgian', 'Geor'],
      ['devanagari', 'Deva'],
      ['bengali', 'Beng'],
      ['gujarati', 'Gujr'],
      ['gurmukhi', 'Guru'],
      ['kannada', 'Knda'],
      ['malayalam', 'Mlym'],
      ['oriya', 'Orya'],
      ['sinhala', 'Sinh'],
      ['tamil', 'Taml'],
      ['telugu', 'Telu'],
      ['thai', 'Thai'],
      ['lao', 'Laoo'],
      ['khmer', 'Khmr'],
      ['myanmar', 'Mymr'],
      ['tibetan', 'Tibt'],
      ['mongolian', 'Mong'],
      ['ethiopic', 'Ethi'],
      ['syriac', 'Syrc'],
      ['thaana', 'Thaa'],
      ['cherokee', 'Cher'],
      ['canadian-aboriginal', 'Cans'],
      ['tifinagh', 'Tfng'],
      ['adlam', 'Adlm'],
      ['javanese', 'Java'],
    ] as const
  ).map(([subset, script]) => ({
    subset,
    label: { type: 'script' as const, code: script },
    script,
  })),
];

export interface CatalogLanguageOption {
  subset: string;
  label: string;
}

/**
 * The languages the catalog's families can be filtered by, named in
 * `locale`, for the subsets some family has.
 */
export function catalogLanguageOptions(
  families: readonly FontCatalogFamily[],
  locale: string,
): CatalogLanguageOption[] {
  const present = new Set(families.flatMap((it) => it.subsets));
  const names = {
    language: new Intl.DisplayNames(locale, { type: 'language' }),
    script: new Intl.DisplayNames(locale, { type: 'script' }),
  };
  return LANGUAGE_SUBSETS.filter((it) => present.has(it.subset))
    .map(({ subset, label }) => ({
      subset,
      label: names[label.type].of(label.code) ?? subset,
    }))
    .sort((a, b) => a.label.localeCompare(b.label, locale));
}

/**
 * The subset a book in `language`, a BCP 47 tag, needs, or `undefined` for a
 * tag that tells none.
 */
export function subsetOfLanguage(
  language: string | undefined,
): string | undefined {
  let locale: Intl.Locale;
  try {
    locale = new Intl.Locale(language?.trim() ?? '').maximize();
  } catch {
    return;
  }
  const match =
    LANGUAGE_SUBSETS.find((it) => it.language === locale.language) ??
    LANGUAGE_SUBSETS.find(
      (it) =>
        it.region === locale.region &&
        // Only the Chinese of Hong Kong has a subset of its own
        locale.language === 'zh',
    ) ??
    LANGUAGE_SUBSETS.find(
      // Subsets told by language or region have no script to match a tag of unknown script by
      (it) => it.script !== undefined && it.script === locale.script,
    );
  return match?.subset;
}

const KNOWN_CATEGORIES = [
  'serif',
  'sans-serif',
  'display',
  'handwriting',
  'monospace',
];

/** The categories some family has, the common ones first. */
export function catalogCategories(
  families: readonly FontCatalogFamily[],
): string[] {
  const present = new Set(families.map((it) => it.category));
  return [
    ...KNOWN_CATEGORIES.filter((it) => present.has(it)),
    ...[...present].filter((it) => !KNOWN_CATEGORIES.includes(it)).sort(),
  ];
}

export interface CatalogFilter {
  query: string;
  /** Families with this subset only; all when absent. */
  subset?: string;
  /** Families of this category only; all when absent. */
  category?: string;
}

// Names are compared without case, spaces or hyphens, so that `opensans`
// and `open-sans` find "Open Sans"
const normalize = (text: string) =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s_-]+/g, '');

function rankOf(family: string, query: string): number | undefined {
  const name = normalize(family);
  if (name === query) return 0;
  if (name.startsWith(query)) return 1;
  const words = family.trim().split(/[\s_-]+/);
  for (let i = 1; i < words.length; i++) {
    if (normalize(words.slice(i).join('')).startsWith(query)) return 2;
  }
  if (name.includes(query)) return 3;
}

/**
 * The families that match `filter`. Without a query they keep the catalog's
 * order, its most popular first; with one, the names that match it more
 * closely come first, each in the catalog's order.
 */
export function searchFontCatalog(
  families: readonly FontCatalogFamily[],
  { query, subset, category }: CatalogFilter,
): FontCatalogFamily[] {
  const filtered = families.filter(
    (it) =>
      (!subset || it.subsets.includes(subset)) &&
      (!category || it.category === category),
  );
  const q = normalize(query);
  if (!q) {
    return filtered;
  }
  const ranked: FontCatalogFamily[][] = [[], [], [], []];
  for (const family of filtered) {
    const rank = rankOf(family.family, q);
    if (rank !== undefined) {
      ranked[rank].push(family);
    }
  }
  return ranked.flat();
}
