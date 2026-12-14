import type { FontCatalogFamily } from './catalog';
import type { Css2AxisValue, Css2Family } from './css2';

export type FontStyleName = 'normal' | 'italic';

export interface CatalogStaticFace {
  weight: number;
  style: FontStyleName;
}

export interface CatalogAxisRange {
  tag: string;
  min: number;
  max: number;
}

/** The faces of a catalog's family chosen to add to the project. */
export type CatalogSelection =
  | { kind: 'static'; faces: CatalogStaticFace[] }
  | {
      kind: 'variable';
      styles: FontStyleName[];
      /** The axes asked for, each as a range; any other axis stays at its default. */
      axes: CatalogAxisRange[];
    };

export const isVariableFamily = (family: FontCatalogFamily) =>
  (family.axes?.length ?? 0) > 0;

export function stylesOf(family: FontCatalogFamily): FontStyleName[] {
  return (['normal', 'italic'] as const).filter(
    (style) => family.weights[style].length > 0,
  );
}

export function staticFacesOf(family: FontCatalogFamily): CatalogStaticFace[] {
  return stylesOf(family)
    .flatMap((style) =>
      family.weights[style].map((weight) => ({ weight, style })),
    )
    .sort(
      (a, b) =>
        a.weight - b.weight ||
        Number(a.style === 'italic') - Number(b.style === 'italic'),
    );
}

// Registered axes have lower-case tags and a meaning CSS knows; custom ones
// only change the design, at the cost of larger files
const isRegisteredAxis = (tag: string) => /^[a-z]/.test(tag);

/**
 * What is chosen before the user chooses: the regular face of a static
 * family, and the upright style of a variable one over the whole range of
 * its registered axes.
 */
export function defaultCatalogSelection(
  family: FontCatalogFamily,
): CatalogSelection {
  const styles = stylesOf(family);
  if (isVariableFamily(family)) {
    return {
      kind: 'variable',
      styles: styles.slice(0, 1),
      axes: (family.axes ?? [])
        .filter((it) => isRegisteredAxis(it.tag))
        .map(({ tag, min, max }) => ({ tag, min, max })),
    };
  }
  const faces = staticFacesOf(family);
  const regular =
    faces.find((it) => it.weight === 400 && it.style === 'normal') ?? faces[0];
  return { kind: 'static', faces: regular ? [regular] : [] };
}

export function isEmptySelection(selection: CatalogSelection): boolean {
  return selection.kind === 'static'
    ? selection.faces.length === 0
    : selection.styles.length === 0;
}

const italValue = (style: FontStyleName) => (style === 'italic' ? 1 : 0);

const rangeValue = ({ min, max }: CatalogAxisRange): Css2AxisValue =>
  min === max ? min : { min, max };

/** The family as a provider's stylesheet asks for it. */
export function selectionToCss2Family(
  family: string,
  selection: CatalogSelection,
): Css2Family {
  if (selection.kind === 'static') {
    const italic = selection.faces.some((it) => it.style === 'italic');
    return {
      family,
      axes: italic ? ['ital', 'wght'] : ['wght'],
      tuples: selection.faces.map(({ weight, style }) =>
        italic ? [italValue(style), weight] : [weight],
      ),
    };
  }
  const italic = selection.styles.includes('italic');
  const ranges = selection.axes.map(rangeValue);
  return {
    family,
    axes: [...(italic ? ['ital'] : []), ...selection.axes.map((it) => it.tag)],
    tuples: selection.styles.map((style) =>
      italic ? [italValue(style), ...ranges] : ranges,
    ),
  };
}

const bounds = (value: Css2AxisValue) =>
  typeof value === 'number'
    ? { min: value, max: value }
    : { min: value.min, max: value.max };

/**
 * What a stylesheet already asks of the family, as a selection of what the
 * catalog offers. A variable family's ranges are joined into one per axis.
 */
export function selectionFromCss2Family(
  family: FontCatalogFamily,
  { axes, tuples }: Css2Family,
): CatalogSelection {
  const axisValue = (tuple: readonly Css2AxisValue[], tag: string) => {
    const index = axes.indexOf(tag);
    return index === -1 ? undefined : tuple[index];
  };
  // A family asked for without tuples gets its default face
  const asked = tuples.length > 0 ? tuples : [[]];
  const styleOf = (tuple: readonly Css2AxisValue[]): FontStyleName => {
    const ital = axisValue(tuple, 'ital');
    return ital !== undefined && bounds(ital).max > 0 ? 'italic' : 'normal';
  };

  if (isVariableFamily(family)) {
    const styles = stylesOf(family).filter((style) =>
      asked.some((tuple) => styleOf(tuple) === style),
    );
    const ranges: CatalogAxisRange[] = [];
    for (const { tag, min, max } of family.axes ?? []) {
      const values = asked
        .map((tuple) => axisValue(tuple, tag))
        .filter((it) => it !== undefined)
        .map(bounds);
      if (values.length > 0) {
        ranges.push({
          tag,
          min: Math.max(min, Math.min(...values.map((it) => it.min))),
          max: Math.min(max, Math.max(...values.map((it) => it.max))),
        });
      }
    }
    return { kind: 'variable', styles, axes: ranges };
  }

  const faces = staticFacesOf(family).filter((face) =>
    asked.some((tuple) => {
      const wght = axisValue(tuple, 'wght');
      const { min, max } = bounds(wght ?? 400);
      return (
        styleOf(tuple) === face.style &&
        face.weight >= min &&
        face.weight <= max
      );
    }),
  );
  return { kind: 'static', faces };
}

export function sameSelection(a: CatalogSelection, b: CatalogSelection) {
  const key = (selection: CatalogSelection) =>
    JSON.stringify(selectionToCss2Family('', selection));
  return key(a) === key(b);
}

/**
 * One face to show a sample of for each end of the chosen range of weights,
 * in each chosen style; each face of a static family.
 */
export function sampleFacesOf(selection: CatalogSelection): {
  style: FontStyleName;
  /** The value of each axis asked for, by tag. */
  axes: Record<string, number>;
}[] {
  if (selection.kind === 'static') {
    return selection.faces.map(({ weight, style }) => ({
      style,
      axes: { wght: weight },
    }));
  }
  const wght = selection.axes.find((it) => it.tag === 'wght');
  const weights = wght ? [...new Set([wght.min, wght.max])] : [undefined];
  return selection.styles.flatMap((style) =>
    weights.map((weight) => ({
      style,
      axes:
        weight === undefined
          ? {}
          : ({ wght: weight } as Record<string, number>),
    })),
  );
}

export type CatalogSampleFace = ReturnType<typeof sampleFacesOf>[number];

/** The face that stands for the family in a list of families. */
export function previewFaceOf(family: FontCatalogFamily): CatalogSampleFace {
  const [style = 'normal'] = stylesOf(family);
  if (isVariableFamily(family)) {
    const wght = family.axes?.find((it) => it.tag === 'wght');
    // Asked for without a weight, a family gets its weight 400
    const outside = wght && (wght.min > 400 || wght.max < 400);
    return { style, axes: outside ? { wght: wght.min } : {} };
  }
  const faces = staticFacesOf(family);
  const face =
    faces.find((it) => it.weight === 400 && it.style === 'normal') ?? faces[0];
  return face
    ? { style: face.style, axes: { wght: face.weight } }
    : { style, axes: {} };
}

/** The family as a stylesheet asks for one face of it. */
export function sampleCss2Family(
  family: string,
  { style, axes }: CatalogSampleFace,
): Css2Family {
  const tags = Object.keys(axes);
  const italic = style === 'italic';
  if (!italic && tags.length === 0) {
    return { family, axes: [], tuples: [] };
  }
  return {
    family,
    axes: [...(italic ? ['ital'] : []), ...tags],
    tuples: [[...(italic ? [1] : []), ...tags.map((tag) => axes[tag])]],
  };
}
