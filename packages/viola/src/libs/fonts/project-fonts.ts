import { resolveStylesheetUrl } from '../user-stylesheets/url';
import type { Css2AxisValue, Css2Request } from './css2';
import { describeCss2Face } from './css2';
import { type FontSrcEntry, scanFontCss } from './font-css';
import { type FontProvider, matchFontProvider } from './provider';

/** `ProviderId` is the union of the ids of the providers the CSS was read with. */
export type ProjectFontSource<ProviderId extends string> =
  | { kind: 'provider'; providerId: ProviderId; url: string }
  | { kind: 'asset'; path: string }
  /** Installed on the device; works only where it is. */
  | { kind: 'local'; name: string }
  /** A stylesheet or font file of no known provider. */
  | { kind: 'external'; url: string };

export interface FontRuleLocation {
  /** The project path of the stylesheet. */
  path: string;
  kind: 'import' | 'font-face';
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
  /** Fetched content of external stylesheets by URL, to read their families from. */
  fetchedStylesheets?: ReadonlyMap<string, string>;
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
      const fetched = fetchedStylesheets?.get(url);
      for (const face of fetched ? scanFontCss(fetched).faces : []) {
        if (face.family) {
          addFace({
            family: face.family,
            source: { kind: 'external', url },
            rule,
            descriptors: descriptorsOf(face.descriptors),
          });
        }
      }
    }

    for (const face of scanned.faces) {
      const source = sourceOfSrc(face.src, path, entryContext);
      if (face.family && source) {
        addFace({
          family: face.family,
          source,
          rule: { path, kind: 'font-face', start: face.start, end: face.end },
          descriptors: descriptorsOf(face.descriptors),
        });
      }
    }
  }
  return { fonts: [...fonts.values()], stylesheets: imported };
}
