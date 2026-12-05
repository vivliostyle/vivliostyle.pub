export interface FontCatalogAxis {
  tag: string;
  min: number;
  max: number;
}

export interface FontCatalogFamily {
  family: string;
  /** `serif`, `sans-serif`, `display`, `handwriting` or `monospace`; a provider's other classes pass through. */
  category: string;
  /** In the subset names of Google Fonts, which other providers are mapped to. */
  subsets: string[];
  /** The weights served for each style. A variable family may list only its default weight; `axes` then gives the range. */
  weights: { normal: number[]; italic: number[] };
  axes?: FontCatalogAxis[];
}

/** The families a provider serves, most popular first. */
export interface FontCatalog {
  provider: string;
  families: FontCatalogFamily[];
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isStrings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((it) => typeof it === 'string');

const isWeights = (value: unknown): value is number[] =>
  Array.isArray(value) && value.every((it) => Number.isFinite(it));

function isAxis(value: unknown): value is FontCatalogAxis {
  return (
    isRecord(value) &&
    typeof value.tag === 'string' &&
    Number.isFinite(value.min) &&
    Number.isFinite(value.max)
  );
}

function isFamily(value: unknown): value is FontCatalogFamily {
  return (
    isRecord(value) &&
    typeof value.family === 'string' &&
    typeof value.category === 'string' &&
    isStrings(value.subsets) &&
    isRecord(value.weights) &&
    isWeights(value.weights.normal) &&
    isWeights(value.weights.italic) &&
    (value.axes === undefined ||
      (Array.isArray(value.axes) && value.axes.every(isAxis)))
  );
}

export function isFontCatalog(value: unknown): value is FontCatalog {
  return (
    isRecord(value) &&
    typeof value.provider === 'string' &&
    Array.isArray(value.families) &&
    value.families.every(isFamily)
  );
}

/** One family per line, so that an update of the snapshot diffs by family. */
export function serializeFontCatalog(catalog: FontCatalog): string {
  const families = catalog.families.map((it) => JSON.stringify(it));
  return `{"provider":${JSON.stringify(catalog.provider)},"families":[\n${families.join(',\n')}\n]}\n`;
}

export async function loadFontCatalog(
  url: string,
  fetcher: typeof fetch = fetch,
): Promise<FontCatalog> {
  const response = await fetcher(url);
  if (!response.ok) {
    throw new Error(`Failed to load the font catalog: ${response.status}`);
  }
  const catalog: unknown = await response.json();
  if (!isFontCatalog(catalog)) {
    throw new Error('The font catalog is malformed');
  }
  return catalog;
}
