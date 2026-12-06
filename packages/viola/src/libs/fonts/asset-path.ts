import { extname, join } from 'pathe';

import type { FontFileFormat } from './file/sfnt';

export const FONT_ASSET_DIRECTORY = 'assets/fonts';

const FONT_EXTENSIONS = ['woff', 'woff2', 'ttf', 'otf'];
const COLLECTION_EXTENSIONS = ['ttc', 'otc'];

export function isFontCollectionFilename(filename: string) {
  return COLLECTION_EXTENSIONS.includes(
    extname(filename).slice(1).toLowerCase(),
  );
}

// ASCII only, so a style sheet can name the file in `url()` without escapes
// and every file system and EPUB reader takes it as it is.
function toSafeStem(name: string) {
  return name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '');
}

/**
 * Where an uploaded font is saved: under the fonts directory by its own name
 * made safe, or by its PostScript name where nothing of its name is left, with
 * a number added against a file already there.
 */
export function fontAssetPath({
  entryContext,
  filename,
  postScriptName,
  format,
  exists,
}: {
  entryContext: string;
  filename: string;
  postScriptName?: string;
  format: FontFileFormat;
  exists: (path: string) => boolean;
}) {
  const extension = extname(filename).slice(1).toLowerCase();
  const stem = filename.slice(0, filename.length - extname(filename).length);
  const safeExtension = FONT_EXTENSIONS.includes(extension)
    ? extension
    : format;
  const safeStem =
    [stem, postScriptName ?? '']
      .map(toSafeStem)
      .find((candidate) => /[A-Za-z0-9]/.test(candidate)) ?? 'font';
  const directory = join(entryContext, FONT_ASSET_DIRECTORY);
  for (let n = 1; ; n++) {
    const path = join(
      directory,
      `${safeStem}${n === 1 ? '' : `-${n}`}.${safeExtension}`,
    );
    if (!exists(path)) return path;
  }
}
