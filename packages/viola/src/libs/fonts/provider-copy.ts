import type { CodePointRanges } from './file/cmap';
import { type FontFaceInput, type FontSrcEntry, scanFontCss } from './font-css';
import type { ProjectFontFace } from './project-fonts';
import type { FontProvider } from './provider';
import {
  ALL_CODE_POINTS,
  formatUnicodeRange,
  intersectRanges,
  parseUnicodeRange,
  unionRanges,
} from './unicode-range';
import {
  UNICODE_RANGE_PRESETS,
  type UnicodeRangePresetId,
} from './unicode-range-presets';

/** The provider has nothing of the selected characters in the face. */
export class EmptyFontCopyError extends Error {
  readonly family: string;

  constructor(family: string) {
    super(`Nothing to copy of ${family}`);
    this.name = 'EmptyFontCopyError';
    this.family = family;
  }
}

/** The characters a copy keeps: every one, or those of some presets. */
export type CopySelection = 'all' | readonly UnicodeRangePresetId[];

/** As the comment before a copy words it. */
export const copySelectionTokens = (selection: CopySelection): string[] =>
  selection === 'all' ? ['all'] : [...selection];

export function readCopySelection(
  tokens: readonly string[],
): CopySelection | undefined {
  if (tokens.length === 1 && tokens[0] === 'all') {
    return 'all';
  }
  const ids = UNICODE_RANGE_PRESETS.map((it) => it.id);
  const presets = tokens.filter((it): it is UnicodeRangePresetId =>
    (ids as readonly string[]).includes(it),
  );
  return presets.length > 0 &&
    presets.length === tokens.length &&
    new Set(presets).size === presets.length
    ? presets
    : undefined;
}

export function selectionRanges(
  selection: CopySelection,
): CodePointRanges | undefined {
  return selection === 'all'
    ? undefined
    : unionRanges(
        ...UNICODE_RANGE_PRESETS.filter((it) => selection.includes(it.id)).map(
          (it) => it.ranges,
        ),
      );
}

/**
 * The provider's stylesheet that asks for `face` alone, as the `@import` it
 * comes from asks for it.
 */
export function providerFaceStylesheetUrl(
  face: ProjectFontFace<string>,
  provider: FontProvider,
): string | undefined {
  if (
    face.source.kind !== 'provider' ||
    face.source.providerId !== provider.id
  ) {
    return;
  }
  const request = provider.parseStylesheetUrl(face.source.url);
  const entry = request?.families.find((it) => it.family === face.family);
  if (!request || !entry) {
    return;
  }
  return provider.buildStylesheetUrl({
    families: [{ ...entry, tuples: face.tuple ? [face.tuple] : [] }],
    ...(request.display && { display: request.display }),
  });
}

// The copy takes these from the font it is a part of
const COPIED_APART = new Set([
  'font-family',
  'src',
  'unicode-range',
  'font-weight',
  'font-style',
  'font-stretch',
]);

export interface CopyFacesOptions {
  /** Where `css` was fetched from, which its URLs are relative to. */
  baseUrl: string;
  family: string;
  /** The weight, style and width the copied faces are selected by. */
  descriptors: Readonly<Record<string, string>>;
  selection: CopySelection;
}

/**
 * The `@font-face` rules of a fetched stylesheet, renamed to `family` and cut
 * down to the characters of `selection`. A rule left with no characters is
 * not copied. A provider splits a family into rules by `unicode-range`, and
 * the URLs of its files say nothing of what they hold, so the ranges are all
 * that is read.
 */
export function copyFontFaces(
  css: string,
  { baseUrl, family, descriptors, selection }: CopyFacesOptions,
): FontFaceInput[] {
  const kept = selectionRanges(selection);
  const resolve = (url: string) => {
    try {
      return new URL(url, baseUrl).href;
    } catch {
      return undefined;
    }
  };
  return scanFontCss(css).faces.flatMap((face) => {
    const src = face.src.flatMap((entry): FontSrcEntry[] => {
      if (entry.kind === 'local') {
        return [entry];
      }
      const url = resolve(entry.url);
      return url ? [{ ...entry, url }] : [];
    });
    if (src.length === 0) {
      return [];
    }
    const written = face.descriptors['unicode-range']?.value;
    // CSS drops a range it cannot read, which leaves the face every character
    const own =
      (written !== undefined && parseUnicodeRange(written)) || undefined;
    let range: string | undefined;
    if (kept) {
      const cut = intersectRanges(own ?? ALL_CODE_POINTS, kept);
      if (cut.length === 0) {
        return [];
      }
      range = formatUnicodeRange(cut);
    } else if (own) {
      range = formatUnicodeRange(own);
    }
    const rest = Object.fromEntries(
      Object.values(face.descriptors)
        .filter((it) => !COPIED_APART.has(it.name))
        .map((it) => [it.name, it.value]),
    );
    return [
      {
        family,
        src,
        descriptors: {
          ...rest,
          ...descriptors,
          ...(range !== undefined && { 'unicode-range': range }),
        },
      },
    ];
  });
}
