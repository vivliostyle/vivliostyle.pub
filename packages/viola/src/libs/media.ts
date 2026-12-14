import { extname } from 'pathe';

export type MediaCategory = 'image' | 'font' | 'audio' | 'video';

export interface MediaAsset {
  path: string;
  filename: string;
  category: MediaCategory;
  mimeType: string;
}

const MEDIA_EXTENSIONS: Record<MediaCategory, readonly string[]> = {
  image: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'],
  font: ['woff', 'woff2', 'ttf', 'otf'],
  audio: ['mp3', 'ogg', 'wav', 'm4a'],
  video: ['mp4', 'webm', 'mov'],
};

const MIME_BY_EXT: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  otf: 'font/otf',
  mp3: 'audio/mpeg',
  ogg: 'audio/ogg',
  wav: 'audio/wav',
  m4a: 'audio/mp4',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
};

export function categorizeAsset(path: string): MediaCategory | null {
  const ext = extname(path).slice(1).toLowerCase();
  if (!ext) return null;
  for (const [category, exts] of Object.entries(MEDIA_EXTENSIONS) as [
    MediaCategory,
    readonly string[],
  ][]) {
    if (exts.includes(ext)) return category;
  }
  return null;
}

export function getMediaAccept(category: MediaCategory): string {
  return MEDIA_EXTENSIONS[category].map((ext) => `.${ext}`).join(',');
}

export function getMimeTypeByExtension(ext: string): string | undefined {
  return MIME_BY_EXT[ext.toLowerCase()];
}

/** The path itself, or the first one free with `-2`, `-3`… before the extension. */
export function availableAssetPath(
  path: string,
  exists: (path: string) => boolean,
) {
  const extension = extname(path);
  const stem = path.slice(0, path.length - extension.length);
  for (let n = 1; ; n++) {
    const candidate = n === 1 ? path : `${stem}-${n}${extension}`;
    if (!exists(candidate)) return candidate;
  }
}

/** 100 MB, in the decimal units the app shows file sizes in. */
export const DEFAULT_MEDIA_FILE_SIZE_LIMIT = 100_000_000;

export interface OversizedMediaFile {
  filename: string;
  /** The limit, in bytes, the file was over. */
  limit: number;
}

/** Splits off the files over `limit` bytes, keeping the order of the rest. */
export function partitionByMediaFileSize<
  T extends { name: string; size: number },
>(
  files: readonly T[],
  limit: number,
): { accepted: T[]; oversized: OversizedMediaFile[] } {
  const accepted: T[] = [];
  const oversized: OversizedMediaFile[] = [];
  for (const file of files) {
    if (file.size > limit) {
      oversized.push({ filename: file.name, limit });
    } else {
      accepted.push(file);
    }
  }
  return { accepted, oversized };
}

/** Decimal units, as the limit is set in. */
export function formatFileSize(bytes: number, locale: string) {
  const [value, unit] =
    // From where kilobytes would round up to 1,000
    bytes >= 999_950
      ? [bytes / (1000 * 1000), 'megabyte']
      : bytes >= 1000
        ? [bytes / 1000, 'kilobyte']
        : [bytes, 'byte'];
  const parts = new Intl.NumberFormat(locale, {
    style: 'unit',
    unit,
    // The short byte does not take a plural ("500 byte")
    unitDisplay: unit === 'byte' ? 'long' : 'short',
    maximumFractionDigits: 1,
  }).formatToParts(value);
  // No space between half-width digits and a full-width unit ("500バイト")
  const fullWidthUnit = parts.some(
    (part) => part.type === 'unit' && /[^ -~]/.test(part.value),
  );
  return parts
    .filter(
      (part) =>
        !(fullWidthUnit && part.type === 'literal' && /^\s+$/.test(part.value)),
    )
    .map((part) => part.value)
    .join('');
}
