import type { Css2AxisValue, Css2Request } from './css2';
import {
  FontCssEditError,
  removeFontFace,
  removeStylesheetImport,
  scanFontCss,
  setStylesheetImportUrl,
} from './font-css';
import type {
  FontRuleLocation,
  ProjectFontFace,
  ProjectFontStylesheet,
} from './project-fonts';
import type { FontProvider } from './provider';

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
  face.rule.kind === 'font-face' || face.source.kind === 'provider';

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
