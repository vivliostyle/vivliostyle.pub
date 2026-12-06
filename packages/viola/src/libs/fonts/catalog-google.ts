import * as v from 'valibot';

import type { FontCatalog } from './catalog.ts';

// `capability=VF` adds the axes of variable families to the response
export const GOOGLE_FONTS_CATALOG_URL =
  'https://www.googleapis.com/webfonts/v1/webfonts?sort=popularity&capability=VF';

// `regular`, `italic`, `700`, `700italic`
const VariantSchema = v.pipe(
  v.string(),
  v.regex(/^(?:regular|italic|[1-9]\d*(?:italic)?)$/),
  v.transform((variant) => ({
    style: variant.endsWith('italic')
      ? ('italic' as const)
      : ('normal' as const),
    weight: Number.parseInt(variant, 10) || 400,
  })),
);

const GoogleFontsResponseSchema = v.object({
  items: v.array(
    v.object({
      family: v.string(),
      category: v.string(),
      subsets: v.array(v.string()),
      variants: v.array(VariantSchema),
      axes: v.optional(
        v.array(
          v.object({ tag: v.string(), start: v.number(), end: v.number() }),
        ),
      ),
    }),
  ),
});

/** Keeps the order of the response, which is asked for by popularity. */
export function normalizeGoogleFonts(response: unknown): FontCatalog<'google'> {
  const { items } = v.parse(GoogleFontsResponseSchema, response);
  return {
    provider: 'google',
    families: items.map(({ family, category, subsets, variants, axes }) => {
      const weightsOf = (style: 'normal' | 'italic') =>
        variants
          .filter((it) => it.style === style)
          .map((it) => it.weight)
          .sort((a, b) => a - b);
      return {
        family,
        category,
        subsets,
        weights: { normal: weightsOf('normal'), italic: weightsOf('italic') },
        ...(axes && {
          axes: axes.map(({ tag, start, end }) => ({
            tag,
            min: start,
            max: end,
          })),
        }),
      };
    }),
  };
}
