export interface FontName {
  id: number;
  /** BCP 47 tag, `und` where the record's language is not known. */
  language: string;
  value: string;
}

export const NAME_ID = {
  copyright: 0,
  family: 1,
  subfamily: 2,
  fullName: 4,
  version: 5,
  postScriptName: 6,
  license: 13,
  licenseUrl: 14,
  typographicFamily: 16,
  typographicSubfamily: 17,
} as const;

const WINDOWS_LANGUAGES: Record<number, string> = {
  1028: 'zh-TW',
  2052: 'zh-CN',
  3076: 'zh-HK',
  4100: 'zh-SG',
  5124: 'zh-MO',
  1033: 'en-US',
  2057: 'en-GB',
  1046: 'pt-BR',
  2070: 'pt-PT',
};

// By the primary language, the low ten bits of a Windows LCID
const WINDOWS_PRIMARY_LANGUAGES: Record<number, string> = {
  1: 'ar',
  4: 'zh',
  5: 'cs',
  7: 'de',
  8: 'el',
  9: 'en',
  10: 'es',
  11: 'fi',
  12: 'fr',
  13: 'he',
  14: 'hu',
  16: 'it',
  17: 'ja',
  18: 'ko',
  19: 'nl',
  20: 'nb',
  21: 'pl',
  22: 'pt',
  25: 'ru',
  29: 'sv',
  30: 'th',
  31: 'tr',
  34: 'uk',
  42: 'vi',
  57: 'hi',
};

const MAC_LANGUAGES: Record<number, string> = {
  0: 'en',
  1: 'fr',
  2: 'de',
  3: 'it',
  4: 'nl',
  6: 'es',
  11: 'ja',
  19: 'zh-Hant',
  23: 'ko',
  33: 'zh-Hans',
};

// Encodings of the Macintosh platform that `TextDecoder` knows
const MAC_ENCODINGS: Record<number, string> = {
  0: 'macintosh',
  1: 'shift_jis',
  2: 'big5',
  3: 'euc-kr',
  25: 'gbk',
};

function decodeUtf16be(bytes: Uint8Array) {
  return new TextDecoder('utf-16be').decode(bytes);
}

function decode(platformId: number, encodingId: number, bytes: Uint8Array) {
  if (platformId === 0) return decodeUtf16be(bytes);
  if (platformId === 3 && [0, 1, 10].includes(encodingId)) {
    return decodeUtf16be(bytes);
  }
  if (platformId === 1 && encodingId in MAC_ENCODINGS) {
    return new TextDecoder(MAC_ENCODINGS[encodingId]).decode(bytes);
  }
  return undefined;
}

export function readNameTable(name: Uint8Array): FontName[] {
  const view = new DataView(name.buffer, name.byteOffset, name.byteLength);
  const format = view.getUint16(0);
  const count = view.getUint16(2);
  const storage = view.getUint16(4);
  const string = (offset: number, length: number) =>
    name.subarray(storage + offset, storage + offset + length);

  const languageTags: string[] = [];
  if (format === 1) {
    const tagsAt = 6 + count * 12;
    const tagCount = view.getUint16(tagsAt);
    for (let i = 0; i < tagCount; i++) {
      const record = tagsAt + 2 + i * 4;
      languageTags.push(
        decodeUtf16be(
          string(view.getUint16(record + 2), view.getUint16(record)),
        ),
      );
    }
  }

  // Records of the Macintosh platform go last, so the Unicode and Windows
  // records, which every current font has, are the ones picked first.
  const names: FontName[] = [];
  const macNames: FontName[] = [];
  for (let i = 0; i < count; i++) {
    const record = 6 + i * 12;
    const platformId = view.getUint16(record);
    const encodingId = view.getUint16(record + 2);
    const languageId = view.getUint16(record + 4);
    const id = view.getUint16(record + 6);
    const bytes = string(
      view.getUint16(record + 10),
      view.getUint16(record + 8),
    );
    const value = decode(platformId, encodingId, bytes)?.replace(/\0+$/, '');
    if (!value) continue;
    let language: string | undefined;
    if (languageId >= 0x8000) {
      language = languageTags[languageId - 0x8000];
    } else if (platformId === 3) {
      language =
        WINDOWS_LANGUAGES[languageId] ??
        WINDOWS_PRIMARY_LANGUAGES[languageId & 0x3ff];
    } else if (platformId === 1) {
      language = MAC_LANGUAGES[languageId];
    }
    (platformId === 1 ? macNames : names).push({
      id,
      language: language ?? 'und',
      value,
    });
  }
  return [...names, ...macNames];
}

function primary(language: string) {
  return language.split('-')[0].toLowerCase();
}

/**
 * The value of a name in the first of `languages` the font has it in, then in
 * English, then in whatever language it has. Languages match by their primary
 * subtag, so the name of the record that comes first wins over a Macintosh
 * record that matches exactly.
 */
export function resolveName(
  names: readonly FontName[],
  id: number,
  languages: readonly string[] = [],
): string | undefined {
  const candidates = names.filter((name) => name.id === id);
  for (const language of [...languages, 'en']) {
    const match = candidates.find(
      (name) => primary(name.language) === primary(language),
    );
    if (match) return match.value;
  }
  return candidates[0]?.value;
}
