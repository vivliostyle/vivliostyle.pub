import * as v from 'valibot';

const FontCatalogFamilySchema = v.object({
  family: v.string(),
  // `serif`, `sans-serif`, `display`, `handwriting` or `monospace`; a
  // provider's other classes pass through
  category: v.string(),
  // In the subset names of Google Fonts, which other providers are mapped to
  subsets: v.array(v.string()),
  // The weights served for each style. A variable family may list only its
  // default weight; `axes` then gives the range.
  weights: v.object({
    normal: v.array(v.number()),
    italic: v.array(v.number()),
  }),
  axes: v.optional(
    v.array(v.object({ tag: v.string(), min: v.number(), max: v.number() })),
  ),
});

/** The families a provider serves, most popular first. */
export const FontCatalogSchema = v.object({
  provider: v.string(),
  families: v.array(FontCatalogFamilySchema),
});

export type FontCatalogFamily = v.InferOutput<typeof FontCatalogFamilySchema>;
export type FontCatalog = v.InferOutput<typeof FontCatalogSchema>;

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
  return v.parse(FontCatalogSchema, await response.json());
}
