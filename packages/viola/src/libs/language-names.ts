import { LANGUAGES } from '@vivliostyle/cli/constants';

export interface LanguageOption {
  code: string;
  name: string;
}

export interface LanguageNames {
  options: readonly LanguageOption[];
  nameOf: (code: string | undefined) => string | undefined;
}

export function buildLanguageNames(
  locale: string,
  languages: Readonly<Record<string, string>>,
): LanguageNames {
  const displayNames = new Intl.DisplayNames(locale, {
    type: 'language',
    // Puts a regional variant right after its language once sorted.
    languageDisplay: 'standard',
    fallback: 'none',
  });
  const collator = new Intl.Collator(locale);
  const inEnglish = new Intl.Locale(locale).language === 'en';
  const named = Object.entries(languages).map(([code, englishName]) => {
    const name = displayName(displayNames, code);
    return {
      code,
      name: name ?? englishName,
      fallback: name === undefined && !inEnglish,
    };
  });
  // Browsers ship trimmed locale data (Chrome lacks names for about 30 of
  // these), and English names would otherwise sort before kana.
  named.sort(
    (a, b) =>
      Number(a.fallback) - Number(b.fallback) ||
      collator.compare(a.name, b.name),
  );
  const options = named.map(({ code, name }) => ({ code, name }));
  const byCode = new Map(options.map((option) => [option.code, option.name]));
  return {
    options,
    nameOf: (code) => (code === undefined ? undefined : byCode.get(code)),
  };
}

function displayName(
  displayNames: Intl.DisplayNames,
  code: string,
): string | undefined {
  try {
    return displayNames.of(code);
  } catch {
    // Throws RangeError on a code that is not a well-formed language tag.
    return undefined;
  }
}

const cache = new Map<string, LanguageNames>();

export function getLanguageNames(locale: string): LanguageNames {
  let names = cache.get(locale);
  if (!names) {
    names = buildLanguageNames(locale, LANGUAGES);
    cache.set(locale, names);
  }
  return names;
}
