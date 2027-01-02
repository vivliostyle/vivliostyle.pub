import { resolveStylesheetUrl } from '../user-stylesheets/url';
import type { Css2AxisValue, Css2Request } from './css2';
import { describeCss2Face } from './css2';
import { selectionKeyOf } from './face-descriptors';
import {
  type FontCssCopy,
  FontCssEditError,
  type FontFaceChanges,
  type FontFaceRule,
  type FontSrcEntry,
  removeFontCopy,
  removeFontFace,
  removeStylesheetImport,
  scanFontCss,
  setStylesheetImportUrl,
  swapFontFaces,
  updateFontFace,
} from './font-css';
import { type FontProvider, matchFontProvider } from './provider';
import { type CopySelection, readCopySelection } from './provider-copy';
import {
  formatUnicodeRange,
  normalizeRanges,
  parseUnicodeRange,
} from './unicode-range';

/** `ProviderId` is the union of the ids of the providers the CSS was read with. */
export type ProjectFontSource<ProviderId extends string> =
  | { kind: 'provider'; providerId: ProviderId; url: string }
  | { kind: 'asset'; path: string }
  /** Installed on the device; works only where it is. */
  | { kind: 'local'; name: string }
  /** A stylesheet or font file of no known provider. */
  | { kind: 'external'; url: string }
  /** `@font-face` rules copied from a provider's stylesheet, which no longer depend on it. */
  | {
      kind: 'provider-copy';
      providerId: ProviderId;
      /** The stylesheet copied from. */
      url: string;
      /** The family copied, which the copy is renamed from. */
      family: string;
      selection: CopySelection;
    };

export interface FontRuleLocation {
  /** The project path of the stylesheet. */
  path: string;
  kind: 'import' | 'font-face' | 'copy';
  start: number;
  end: number;
}

export interface ProjectFontFace<ProviderId extends string> {
  family: string;
  source: ProjectFontSource<ProviderId>;
  /** The rule of the project's CSS that brings the face in. */
  rule: FontRuleLocation;
  /** Descriptors other than `font-family` and `src`: as written, or as a provider's request implies. */
  descriptors: Record<string, string>;
  /** The tuple of a provider's request that asks for the face; none for the family's default face. */
  tuple?: Css2AxisValue[];
  /** How many rules of an external stylesheet split the face by `unicode-range`; none for a single rule. */
  subsets?: number;
}

export interface ProjectFont<ProviderId extends string> {
  /** As first written; CSS matches family names case-insensitively. */
  family: string;
  faces: ProjectFontFace<ProviderId>[];
}

export interface ProjectFontStylesheet<ProviderId extends string> {
  url: string;
  rule: FontRuleLocation;
  effective: boolean;
  provider?: { id: ProviderId; request: Css2Request };
}

export interface ProjectFonts<ProviderId extends string> {
  fonts: ProjectFont<ProviderId>[];
  /** Every external stylesheet imported, those whose families are not known included. */
  stylesheets: ProjectFontStylesheet<ProviderId>[];
}

export interface ReadProjectFontsOptions<ProviderId extends string> {
  providers: readonly FontProvider<ProviderId>[];
  /** The config's `entryContext`, which relative URLs in the stylesheets name files of. */
  entryContext: string;
  /**
   * Fetched content of external stylesheets by URL, to read their families
   * from: each with those it imports, in cascade order.
   */
  fetchedStylesheets?: ReadonlyMap<string, readonly string[]>;
}

function sourceOfUrl(
  url: string,
  stylesheetPath: string,
  entryContext: string,
): ProjectFontSource<never> {
  const target = resolveStylesheetUrl(url, stylesheetPath, entryContext);
  return target.kind === 'project'
    ? { kind: 'asset', path: target.path }
    : { kind: 'external', url };
}

/** A face that has a copy in the project or on the web works everywhere, whatever it lists first. */
function sourceOfSrc(
  src: readonly FontSrcEntry[],
  stylesheetPath: string,
  entryContext: string,
): ProjectFontSource<never> | undefined {
  const sources = src.map((entry) =>
    entry.kind === 'local'
      ? ({ kind: 'local', name: entry.name } as const)
      : sourceOfUrl(entry.url, stylesheetPath, entryContext),
  );
  return (
    sources.find((it) => it.kind === 'asset') ??
    sources.find((it) => it.kind === 'external') ??
    sources[0]
  );
}

function descriptorsOf(
  descriptors: Record<string, { value: string }>,
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [name, { value }] of Object.entries(descriptors)) {
    if (name !== 'font-family' && name !== 'src') {
      result[name] = value;
    }
  }
  return result;
}

/** The `unicode-range` of rules that make one face: none once one of them is for every character. */
function unionUnicodeRange(
  values: readonly (string | undefined)[],
): Record<string, string> {
  const ranges = values.map((value) =>
    value === undefined ? undefined : parseUnicodeRange(value),
  );
  return ranges.every((it) => it !== undefined)
    ? { 'unicode-range': formatUnicodeRange(normalizeRanges(ranges.flat())) }
    : {};
}

/**
 * Reads the `@font-face` rules an external stylesheet brings in, with those that
 * split one face into subsets by `unicode-range` as the one face they make.
 */
function readExternalFaces(
  rules: readonly FontFaceRule[],
): Pick<ProjectFontFace<never>, 'family' | 'descriptors' | 'subsets'>[] {
  const faces = new Map<
    string,
    {
      family: string;
      descriptors: Record<string, string>;
      ranges: (string | undefined)[];
    }
  >();
  for (const { family, descriptors: written } of rules) {
    if (!family) {
      continue;
    }
    const { 'unicode-range': range, ...descriptors } = descriptorsOf(written);
    const key = JSON.stringify([
      family.toLowerCase(),
      ...Object.entries(descriptors).sort(([a], [b]) => (a < b ? -1 : 1)),
    ]);
    const face = faces.get(key);
    if (face) {
      face.ranges.push(range);
    } else {
      faces.set(key, { family, descriptors, ranges: [range] });
    }
  }
  return [...faces.values()].map(({ family, descriptors, ranges }) => ({
    family,
    descriptors: {
      ...descriptors,
      // A face in one rule keeps its range as written, one CSS drops included
      ...(ranges.length > 1
        ? unionUnicodeRange(ranges)
        : ranges[0] !== undefined && { 'unicode-range': ranges[0] }),
    },
    ...(ranges.length > 1 && { subsets: ranges.length }),
  }));
}

/**
 * A copy of a provider's family reads as one face, which covers what its
 * rules cover together, unless an edit by hand made the browser select its
 * rules apart.
 */
function readCopy<ProviderId extends string>(
  copy: FontCssCopy,
  faces: readonly FontFaceRule[],
  path: string,
  providers: readonly FontProvider<ProviderId>[],
): ProjectFontFace<ProviderId> | undefined {
  const match = matchFontProvider(providers, copy.url);
  const selection = readCopySelection(copy.selection);
  const copiedFamily =
    match?.request.families.length === 1
      ? match.request.families[0].family
      : undefined;
  const rules = copy.faces.map((index) => faces[index]);
  const family = rules[0]?.family;
  if (!match || !selection || !copiedFamily || !family) {
    return;
  }
  const keys = new Set(
    rules.map((rule) => selectionKeyOf(descriptorsOf(rule.descriptors))),
  );
  if (keys.size > 1) {
    return;
  }
  const { 'unicode-range': _, ...descriptors } = descriptorsOf(
    rules[0].descriptors,
  );
  return {
    family,
    source: {
      kind: 'provider-copy',
      providerId: match.provider.id,
      url: copy.url,
      family: copiedFamily,
      selection,
    },
    rule: { path, kind: 'copy', start: copy.start, end: copy.end },
    descriptors: {
      ...descriptors,
      ...unionUnicodeRange(
        rules.map((rule) => rule.descriptors['unicode-range']?.value),
      ),
    },
  };
}

const isExternalStylesheet = (url: string) =>
  /^(?:[a-z][a-z\d+.-]*:)?\/\//i.test(url);

/**
 * Gathers the fonts the project's stylesheets define, in cascade order. Faces
 * come from `@font-face` rules and from the families external stylesheets are
 * known to define: from the URL for a provider's, from their content when
 * fetched for any other.
 */
export function readProjectFonts<ProviderId extends string>(
  stylesheets: readonly { path: string; css: string }[],
  {
    providers,
    entryContext,
    fetchedStylesheets,
  }: ReadProjectFontsOptions<ProviderId>,
): ProjectFonts<ProviderId> {
  const fonts = new Map<string, ProjectFont<ProviderId>>();
  const addFace = (face: ProjectFontFace<ProviderId>) => {
    const key = face.family.toLowerCase();
    let font = fonts.get(key);
    if (!font) {
      font = { family: face.family, faces: [] };
      fonts.set(key, font);
    }
    font.faces.push(face);
  };
  const imported: ProjectFontStylesheet<ProviderId>[] = [];

  for (const { path, css } of stylesheets) {
    const scanned = scanFontCss(css);
    for (const { url, start, end, effective } of scanned.imports) {
      if (!isExternalStylesheet(url)) {
        continue;
      }
      const rule: FontRuleLocation = { path, kind: 'import', start, end };
      const match = matchFontProvider(providers, url);
      imported.push({
        url,
        rule,
        effective,
        ...(match && {
          provider: { id: match.provider.id, request: match.request },
        }),
      });
      if (!effective) {
        continue;
      }
      if (match) {
        const source = {
          kind: 'provider',
          providerId: match.provider.id,
          url,
        } as const;
        for (const { family, axes, tuples } of match.request.families) {
          for (const tuple of tuples.length > 0 ? tuples : [undefined]) {
            addFace({
              family,
              source,
              rule,
              descriptors: describeCss2Face(axes, tuple),
              ...(tuple && { tuple }),
            });
          }
        }
        continue;
      }
      const fetched = fetchedStylesheets?.get(url) ?? [];
      for (const face of readExternalFaces(
        fetched.flatMap((it) => scanFontCss(it).faces),
      )) {
        addFace({ ...face, source: { kind: 'external', url }, rule });
      }
    }

    const copies = new Map<number, ProjectFontFace<ProviderId>>();
    const copied = new Set<number>();
    for (const copy of scanned.copies) {
      const face = readCopy(copy, scanned.faces, path, providers);
      if (face) {
        copies.set(copy.faces[0], face);
        for (const index of copy.faces) {
          copied.add(index);
        }
      }
    }
    scanned.faces.forEach((face, index) => {
      const copy = copies.get(index);
      if (copy) {
        addFace(copy);
        return;
      }
      // A face lists what its rule names, so that it can be removed though no browser loads it
      const source = sourceOfSrc(
        [...face.src, ...face.ignoredSrc],
        path,
        entryContext,
      );
      if (face.family && source && !copied.has(index)) {
        addFace({
          family: face.family,
          source,
          rule: { path, kind: 'font-face', start: face.start, end: face.end },
          descriptors: descriptorsOf(face.descriptors),
        });
      }
    });
  }
  return { fonts: [...fonts.values()], stylesheets: imported };
}

export type ProjectFontRemoval<ProviderId extends string> =
  | { kind: 'faces'; faces: readonly ProjectFontFace<ProviderId>[] }
  /** The `@import` of the stylesheet, with every face it brings in. */
  | { kind: 'stylesheet'; stylesheet: ProjectFontStylesheet<ProviderId> };

export interface RemoveProjectFontOptions<ProviderId extends string> {
  /** The project path of the stylesheet being edited. */
  path: string;
  /** The stylesheet as the faces were read from it. */
  readFrom: string;
  providers: readonly FontProvider<ProviderId>[];
}

/**
 * A face of a stylesheet that is not a provider's comes with the other faces
 * of the stylesheet, which only go along with the whole `@import`.
 */
export const isRemovableFace = (face: ProjectFontFace<string>) =>
  face.rule.kind !== 'import' || face.source.kind === 'provider';

interface RuleRemoval {
  rule: FontRuleLocation;
  /** Faces to take out of a provider's request; the whole rule when absent. */
  requested?: { providerId: string; faces: ProjectFontFace<string>[] };
}

const sameTuple = (
  a: readonly Css2AxisValue[] | undefined,
  b: readonly Css2AxisValue[] | undefined,
) => JSON.stringify(a ?? []) === JSON.stringify(b ?? []);

function withoutFaces(
  request: Css2Request,
  faces: readonly ProjectFontFace<string>[],
): Css2Request {
  const families = request.families.flatMap((entry) => {
    const removed = faces.filter((face) => face.family === entry.family);
    if (removed.length === 0) {
      return [entry];
    }
    const tuples = entry.tuples.filter(
      (tuple) => !removed.some((face) => sameTuple(face.tuple, tuple)),
    );
    // A family without tuples asks for its default face, which is not what
    // is left once the faces asked for are gone
    const keeps =
      entry.tuples.length > 0
        ? tuples.length > 0
        : !removed.some((face) => !face.tuple);
    return keeps ? [{ ...entry, tuples }] : [];
  });
  return { ...request, families };
}

/**
 * Takes faces out of the stylesheet `css`: the `@font-face` rules that define
 * them, and from a provider's stylesheet only the families or tuples that ask
 * for them, dropping the `@import` once it asks for nothing. The rules are
 * found again in `css`, which may have changed since the faces were read; a
 * rule that is not where it was reads as `not-found`.
 */
export function removeProjectFont<ProviderId extends string>(
  css: string,
  removal: ProjectFontRemoval<ProviderId>,
  { path, readFrom, providers }: RemoveProjectFontOptions<ProviderId>,
): string {
  const rules = new Map<number, RuleRemoval>();
  if (removal.kind === 'stylesheet') {
    rules.set(removal.stylesheet.rule.start, {
      rule: removal.stylesheet.rule,
    });
  } else {
    for (const face of removal.faces) {
      if (!isRemovableFace(face)) {
        throw new FontCssEditError('not-found');
      }
      const { rule, source } = face;
      if (source.kind !== 'provider') {
        rules.set(rule.start, { rule });
        continue;
      }
      const existing = rules.get(rule.start);
      if (existing?.requested) {
        existing.requested.faces.push(face);
      } else {
        rules.set(rule.start, {
          rule,
          requested: { providerId: source.providerId, faces: [face] },
        });
      }
    }
  }
  if (rules.size === 0) {
    throw new FontCssEditError('not-found');
  }

  let out = css;
  // Back to front, so that the offsets of the others stay valid
  const ordered = [...rules.values()].sort(
    (a, b) => b.rule.start - a.rule.start,
  );
  for (const { rule, requested } of ordered) {
    const { start, end } = rule;
    if (
      rule.path !== path ||
      out.slice(start, end) !== readFrom.slice(start, end)
    ) {
      throw new FontCssEditError('not-found');
    }
    if (rule.kind === 'font-face') {
      out = removeFontFace(out, start);
      continue;
    }
    if (rule.kind === 'copy') {
      out = removeFontCopy(out, start);
      continue;
    }
    if (!requested) {
      out = removeStylesheetImport(out, start);
      continue;
    }
    const url = scanFontCss(out).imports.find((it) => it.start === start)?.url;
    const provider = providers.find((it) => it.id === requested.providerId);
    const request = url && provider?.parseStylesheetUrl(url);
    if (!provider || !request) {
      throw new FontCssEditError('not-found');
    }
    const rest = withoutFaces(request, requested.faces);
    out =
      rest.families.length > 0
        ? setStylesheetImportUrl(out, start, provider.buildStylesheetUrl(rest))
        : removeStylesheetImport(out, start);
  }
  return out;
}

/** Only an `@font-face` rule has descriptors of its own to edit. */
export const isEditableFace = (face: ProjectFontFace<string>) =>
  face.rule.kind === 'font-face';

/** Faces whose rules stand in the stylesheet in the order they are tried. */
export const isMovableFace = (face: ProjectFontFace<string>) =>
  face.rule.kind !== 'import';

export interface EditProjectFontOptions {
  /** The project path of the stylesheet being edited. */
  path: string;
  /** The stylesheet as the faces were read from it. */
  readFrom: string;
}

function assertReadRule(
  css: string,
  rule: FontRuleLocation,
  kinds: readonly FontRuleLocation['kind'][],
  { path, readFrom }: EditProjectFontOptions,
) {
  const { start, end } = rule;
  if (
    !kinds.includes(rule.kind) ||
    rule.path !== path ||
    css.slice(start, end) !== readFrom.slice(start, end)
  ) {
    throw new FontCssEditError('not-found');
  }
}

/**
 * Changes the descriptors of the `@font-face` rule of `face` in `css`, which
 * may have changed since the face was read; a rule that is not where it was
 * reads as `not-found`.
 */
export function updateProjectFontFace(
  css: string,
  face: ProjectFontFace<string>,
  changes: FontFaceChanges,
  options: EditProjectFontOptions,
): string {
  assertReadRule(css, face.rule, ['font-face'], options);
  return updateFontFace(css, face.rule.start, changes);
}

/**
 * Swaps the rules of two faces, `@font-face` rules or copies, which changes
 * which of them wins where their ranges overlap.
 */
export function swapProjectFontFaces(
  css: string,
  a: ProjectFontFace<string>,
  b: ProjectFontFace<string>,
  options: EditProjectFontOptions,
): string {
  assertReadRule(css, a.rule, ['font-face', 'copy'], options);
  assertReadRule(css, b.rule, ['font-face', 'copy'], options);
  return swapFontFaces(css, a.rule.start, b.rule.start);
}
