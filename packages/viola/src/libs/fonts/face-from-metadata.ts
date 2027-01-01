import { basename, dirname, extname, relative } from 'pathe';

import { resolveStylesheetUrl } from '../user-stylesheets/url';
import type { FontAxis, FontMetadata } from './file/metadata';
import { NAME_ID, resolveName } from './file/names';
import type { FontFileFormat } from './file/sfnt';
import type { FontFaceInput } from './font-css';

const FORMAT_HINTS: Record<FontFileFormat, string> = {
  woff2: 'woff2',
  woff: 'woff',
  ttf: 'truetype',
  otf: 'opentype',
};

// usWidthClass 1–9 as the percentages CSS gives the keywords of `font-stretch`
const WIDTH_CLASSES = [50, 62.5, 75, 87.5, 100, 112.5, 125, 150, 200];

/**
 * The family name a style sheet names the font by: the typographic family,
 * which keeps the weights of a family together, before the legacy one that
 * splits off all but four styles. English first, since the name is written
 * into CSS that any locale reads.
 */
export function fontFamilyOfMetadata(
  metadata: Pick<FontMetadata, 'names'>,
): string | undefined {
  const name =
    resolveName(metadata.names, NAME_ID.typographicFamily) ??
    resolveName(metadata.names, NAME_ID.family);
  return name?.trim() || undefined;
}

/** The family's name in the first of `languages` the font has one in, when it is not the name CSS uses. */
export function localizedFontFamilyOfMetadata(
  metadata: Pick<FontMetadata, 'names'>,
  languages: readonly string[],
): string | undefined {
  const name = (
    resolveName(metadata.names, NAME_ID.typographicFamily, languages) ??
    resolveName(metadata.names, NAME_ID.family, languages)
  )?.trim();
  return name && name !== fontFamilyOfMetadata(metadata) ? name : undefined;
}

const formatNumber = (value: number) =>
  String(Math.round(value * 100) / 100).replace(/^-0$/, '0');

function range(axis: FontAxis | undefined, scale = (v: number) => v) {
  if (!axis) {
    return;
  }
  const [low, high] = [scale(axis.min), scale(axis.max)].sort((a, b) => a - b);
  return { low, high };
}

function weightOf({ axes, weight }: FontMetadata): string | undefined {
  const axis = range(axes.find((it) => it.tag === 'wght'));
  if (axis && axis.low >= 1 && axis.high <= 1000 && axis.low < axis.high) {
    return `${formatNumber(axis.low)} ${formatNumber(axis.high)}`;
  }
  // Some old fonts give the weight in hundreds; those are left to the browser
  if (weight !== undefined && weight >= 100 && weight <= 1000) {
    return formatNumber(weight);
  }
}

function styleOf({ axes, italic }: FontMetadata): string | undefined {
  if (italic) {
    return 'italic';
  }
  // `slnt` leans to the right below zero, `oblique` above
  const axis = range(
    axes.find((it) => it.tag === 'slnt'),
    (v) => -v,
  );
  if (axis && axis.low >= -90 && axis.high <= 90 && axis.low < axis.high) {
    return `oblique ${formatNumber(axis.low)}deg ${formatNumber(axis.high)}deg`;
  }
}

function stretchOf({ axes, width }: FontMetadata): string | undefined {
  const axis = range(axes.find((it) => it.tag === 'wdth'));
  if (axis && axis.low > 0 && axis.low < axis.high) {
    return `${formatNumber(axis.low)}% ${formatNumber(axis.high)}%`;
  }
  const percentage = width === undefined ? undefined : WIDTH_CLASSES[width - 1];
  if (percentage !== undefined && percentage !== 100) {
    return `${formatNumber(percentage)}%`;
  }
}

/**
 * The descriptors that select the face: its weight, style and width, as
 * ranges for a variable font. Those that are CSS's defaults are left out.
 */
export function faceDescriptorsOfMetadata(
  metadata: FontMetadata,
): Record<string, string> {
  const descriptors: Record<string, string> = {};
  const weight = weightOf(metadata);
  const style = styleOf(metadata);
  const stretch = stretchOf(metadata);
  if (weight) descriptors['font-weight'] = weight;
  if (style) descriptors['font-style'] = style;
  if (stretch) descriptors['font-stretch'] = stretch;
  return descriptors;
}

/** Thrown for a file a style sheet at that place cannot name. */
export class FontAssetUrlError extends Error {
  constructor(path: string) {
    super(`${path} is not a file the publication serves`);
    this.name = 'FontAssetUrlError';
  }
}

/**
 * The URL a style sheet at `stylesheetPath` names the project file at
 * `assetPath` by, as `@vivliostyle/cli` serves the publication: relative to
 * the root that the files of `entryContext` are served at.
 */
export function fontAssetUrl({
  assetPath,
  stylesheetPath,
  entryContext,
}: {
  assetPath: string;
  stylesheetPath: string;
  entryContext: string;
}): string {
  const urlPath = relative(entryContext || '.', assetPath);
  const url = relative(dirname(stylesheetPath), urlPath)
    .split('/')
    .map((segment) =>
      segment === '..' ? segment : encodeURIComponent(segment),
    )
    .join('/');
  const target = resolveStylesheetUrl(url, stylesheetPath, entryContext);
  if (target.kind !== 'project' || target.path !== assetPath) {
    throw new FontAssetUrlError(assetPath);
  }
  return url;
}

/**
 * The `@font-face` rule that makes an uploaded font file a face of `family`,
 * with the weight, style and width the file declares.
 */
export function fontFaceFromMetadata(
  metadata: FontMetadata,
  {
    family,
    assetPath,
    stylesheetPath,
    entryContext,
  }: {
    /** Defaults to the family the file names. */
    family?: string;
    assetPath: string;
    stylesheetPath: string;
    entryContext: string;
  },
): FontFaceInput {
  return {
    family:
      family?.trim() ||
      fontFamilyOfMetadata(metadata) ||
      basename(assetPath, extname(assetPath)),
    src: [
      {
        kind: 'url',
        url: fontAssetUrl({ assetPath, stylesheetPath, entryContext }),
        format: FORMAT_HINTS[metadata.format],
      },
    ],
    descriptors: faceDescriptorsOfMetadata(metadata),
  };
}
