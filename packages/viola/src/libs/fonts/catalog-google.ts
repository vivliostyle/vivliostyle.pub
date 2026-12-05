import type {
  FontCatalog,
  FontCatalogAxis,
  FontCatalogFamily,
} from './catalog.ts';

// `capability=VF` adds the axes of variable families to the response
export const GOOGLE_FONTS_CATALOG_URL =
  'https://www.googleapis.com/webfonts/v1/webfonts?sort=popularity&capability=VF';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function strings(value: unknown, what: string): string[] {
  if (!Array.isArray(value) || value.some((it) => typeof it !== 'string')) {
    throw new Error(`Google Fonts: ${what} is not a list of strings`);
  }
  return value;
}

function weightsOf(family: string, variants: string[]) {
  const weights = { normal: [] as number[], italic: [] as number[] };
  for (const variant of variants) {
    const match = variant.match(/^(regular|\d+)?(italic)?$/);
    if (!match || variant === '') {
      throw new Error(
        `Google Fonts: unknown variant "${variant}" of ${family}`,
      );
    }
    const weight = !match[1] || match[1] === 'regular' ? 400 : Number(match[1]);
    weights[match[2] ? 'italic' : 'normal'].push(weight);
  }
  weights.normal.sort((a, b) => a - b);
  weights.italic.sort((a, b) => a - b);
  return weights;
}

function axesOf(family: string, axes: unknown): FontCatalogAxis[] | undefined {
  if (axes === undefined) {
    return undefined;
  }
  if (!Array.isArray(axes)) {
    throw new Error(`Google Fonts: axes of ${family} is not a list`);
  }
  return axes.map((axis: unknown) => {
    if (
      !isRecord(axis) ||
      typeof axis.tag !== 'string' ||
      !Number.isFinite(axis.start) ||
      !Number.isFinite(axis.end)
    ) {
      throw new Error(`Google Fonts: malformed axis of ${family}`);
    }
    return {
      tag: axis.tag,
      min: axis.start as number,
      max: axis.end as number,
    };
  });
}

/** Keeps the order of the response, which is asked for by popularity. */
export function normalizeGoogleFonts(response: unknown): FontCatalog {
  if (!isRecord(response) || !Array.isArray(response.items)) {
    throw new Error('Google Fonts: the response has no items');
  }
  const families = response.items.map((item: unknown): FontCatalogFamily => {
    if (!isRecord(item) || typeof item.family !== 'string') {
      throw new Error('Google Fonts: an item has no family');
    }
    const { family } = item;
    if (typeof item.category !== 'string') {
      throw new Error(`Google Fonts: ${family} has no category`);
    }
    const axes = axesOf(family, item.axes);
    return {
      family,
      category: item.category,
      subsets: strings(item.subsets, `subsets of ${family}`),
      weights: weightsOf(
        family,
        strings(item.variants, `variants of ${family}`),
      ),
      ...(axes && { axes }),
    };
  });
  return { provider: 'google', families };
}
