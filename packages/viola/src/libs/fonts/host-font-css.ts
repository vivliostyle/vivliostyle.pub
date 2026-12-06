import { isSafeDeclarationValue } from '../css/scanner';
import {
  resolveStylesheetUrl,
  type StylesheetUrlTarget,
} from '../user-stylesheets/url';
import {
  type FontFaceDescriptor,
  type FontSrcEntry,
  scanFontCss,
  serializeFontFamily,
  serializeFontSrc,
} from './font-css';

export type HostFontSheetRef =
  | { kind: 'package'; packageName: string }
  | { kind: 'project'; path: string };

/** A stylesheet whose font rules the app's own document takes on. */
export type HostFontSheet = HostFontSheetRef & { css: string };

export type UnresolvedFontReason =
  /** The theme package's own files are not served to the app. */
  | 'package-file'
  /** A project stylesheet or a package imported by a stylesheet; its rules are not read. */
  | 'local-import'
  | 'root-relative'
  | 'outside';

export interface UnresolvedFontRule {
  sheet: HostFontSheetRef;
  kind: 'import' | 'font-face';
  /** Source range of the rule in its stylesheet. */
  start: number;
  end: number;
  url: string;
  reason: UnresolvedFontReason;
}

export type HostFontPart =
  | { kind: 'stylesheet'; url: string }
  | { kind: 'font-face'; css: string };

export interface HostFontRules {
  /** In cascade order. */
  parts: HostFontPart[];
  /** Project paths of the font files the rules name. */
  assets: string[];
  unresolved: UnresolvedFontRule[];
}

export interface HostFontOptions {
  /** The config's `entryContext`. */
  entryContext: string;
  /** Where the app serves the project file at `path`, which the publication serves at `urlPath`. */
  assetUrl: (file: { path: string; urlPath: string }) => string;
}

const ABSOLUTE_URL = /^(?:[a-z][a-z\d+.-]*:|\/\/)/i;
const DESCRIPTOR_NAME = /^[a-z][a-z-]*$/;

function formatFontFace(
  family: string,
  src: readonly FontSrcEntry[],
  descriptors: Record<string, FontFaceDescriptor>,
): string {
  const declarations = [
    `font-family:${serializeFontFamily(family)}`,
    `src:${serializeFontSrc(src)}`,
  ];
  for (const [name, { value }] of Object.entries(descriptors)) {
    if (
      name !== 'font-family' &&
      name !== 'src' &&
      DESCRIPTOR_NAME.test(name) &&
      isSafeDeclarationValue(value)
    ) {
      declarations.push(`${name}:${value.trim()}`);
    }
  }
  return `@font-face{${declarations.join(';')}}`;
}

function resolveSheetUrl(
  sheet: HostFontSheet,
  url: string,
  entryContext: string,
): StylesheetUrlTarget | { kind: 'package-file'; url: string } {
  if (sheet.kind === 'project') {
    return resolveStylesheetUrl(url, sheet.path, entryContext);
  }
  return ABSOLUTE_URL.test(url)
    ? { kind: 'absolute', url }
    : { kind: 'package-file', url };
}

/**
 * Picks the font rules out of the stylesheets that style the book, for the
 * app's document to take on: `@font-face` does nothing in a shadow tree, nor
 * `@import` in a constructed stylesheet, so the editor cannot load fonts by
 * itself. External stylesheets are left for the caller to fetch; URLs of
 * project files are pointed to where the app serves them, resolved as the
 * publication resolves them.
 */
export function extractHostFontRules(
  sheets: readonly HostFontSheet[],
  { entryContext, assetUrl }: HostFontOptions,
): HostFontRules {
  const parts: HostFontPart[] = [];
  const assets = new Set<string>();
  const unresolved: UnresolvedFontRule[] = [];
  for (const sheet of sheets) {
    const ref: HostFontSheetRef =
      sheet.kind === 'package'
        ? { kind: 'package', packageName: sheet.packageName }
        : { kind: 'project', path: sheet.path };
    const scanned = scanFontCss(sheet.css);

    for (const { url, start, end, effective } of scanned.imports) {
      if (!effective) {
        continue;
      }
      const target = resolveSheetUrl(sheet, url, entryContext);
      if (target.kind === 'absolute') {
        parts.push({ kind: 'stylesheet', url });
      } else {
        const reason = target.kind === 'project' ? 'local-import' : target.kind;
        unresolved.push({
          sheet: ref,
          kind: 'import',
          start,
          end,
          url,
          reason,
        });
      }
    }

    for (const face of scanned.faces) {
      if (!face.family) {
        continue;
      }
      const src: FontSrcEntry[] = [];
      for (const entry of face.src) {
        if (entry.kind === 'local') {
          src.push(entry);
          continue;
        }
        const target = resolveSheetUrl(sheet, entry.url, entryContext);
        if (target.kind === 'absolute') {
          src.push(entry);
        } else if (target.kind === 'project') {
          assets.add(target.path);
          src.push({ ...entry, url: assetUrl(target) });
        } else {
          unresolved.push({
            sheet: ref,
            kind: 'font-face',
            start: face.start,
            end: face.end,
            url: entry.url,
            reason: target.kind,
          });
        }
      }
      if (src.length > 0) {
        parts.push({
          kind: 'font-face',
          css: formatFontFace(face.family, src, face.descriptors),
        });
      }
    }
  }
  return { parts, assets: [...assets], unresolved };
}

/**
 * Reads the `@font-face` rules of a fetched stylesheet, with URLs resolved
 * against where it was fetched from, and the stylesheets it imports.
 */
export function readExternalFontCss(
  css: string,
  baseUrl: string,
): { imports: string[]; faces: string[] } {
  const resolve = (url: string) => {
    try {
      return new URL(url, baseUrl).href;
    } catch {
      return undefined;
    }
  };
  const scanned = scanFontCss(css);
  const imports = scanned.imports.flatMap(({ url, effective }) => {
    const resolved = effective ? resolve(url) : undefined;
    return resolved ? [resolved] : [];
  });
  const faces = scanned.faces.flatMap((face) => {
    const src = face.src.flatMap((entry): FontSrcEntry[] => {
      if (entry.kind === 'local') {
        return [entry];
      }
      const url = resolve(entry.url);
      return url ? [{ ...entry, url }] : [];
    });
    return face.family && src.length > 0
      ? [formatFontFace(face.family, src, face.descriptors)]
      : [];
  });
  return { imports, faces };
}

export interface HostFontStylesheetFailure {
  url: string;
  message: string;
}

const MAX_IMPORT_DEPTH = 4;

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/**
 * Expands the external stylesheets of `parts` into their `@font-face` rules.
 * Only those rules reach the app's document, never the rest of a stylesheet
 * the project names.
 */
export async function composeHostFontRules(
  parts: readonly HostFontPart[],
  load: (url: string) => Promise<string>,
): Promise<{ rules: string[]; failures: HostFontStylesheetFailure[] }> {
  const failures: HostFontStylesheetFailure[] = [];
  const expand = async (
    url: string,
    seen: Set<string>,
    depth: number,
  ): Promise<string[]> => {
    if (seen.has(url) || depth > MAX_IMPORT_DEPTH) {
      return [];
    }
    seen.add(url);
    let css: string;
    try {
      css = await load(url);
    } catch (error) {
      failures.push({ url, message: messageOf(error) });
      return [];
    }
    const { imports, faces } = readExternalFontCss(css, url);
    const imported = await Promise.all(
      imports.map((it) => expand(it, seen, depth + 1)),
    );
    return [...imported.flat(), ...faces];
  };
  const expanded = await Promise.all(
    parts.map((part) =>
      part.kind === 'font-face' ? [part.css] : expand(part.url, new Set(), 0),
    ),
  );
  return { rules: expanded.flat(), failures };
}

export interface StylesheetLoaderOptions {
  fetchText: (url: string) => Promise<string>;
  /** How long a failure is kept before the next request tries again. */
  failureTtlMs?: number;
  now?: () => number;
}

/** Fetches each stylesheet once; a failure is retried only after a while, as edits ask again on every keystroke. */
export function createStylesheetLoader({
  fetchText,
  failureTtlMs = 15_000,
  now = Date.now,
}: StylesheetLoaderOptions): (url: string) => Promise<string> {
  const cache = new Map<string, { promise: Promise<string>; at: number }>();
  return (url) => {
    const cached = cache.get(url);
    if (cached) {
      return cached.promise;
    }
    const entry = { promise: fetchText(url), at: now() };
    cache.set(url, entry);
    entry.promise.catch(() => {
      const expiresIn = Math.max(0, entry.at + failureTtlMs - now());
      setTimeout(() => {
        if (cache.get(url) === entry) {
          cache.delete(url);
        }
      }, expiresIn);
    });
    return entry.promise;
  };
}

/** Any rule the sheet parses, to keep the rules at the indices `syncRules` expects. */
const PLACEHOLDER_RULE = '@media not all{}';

/**
 * Brings the rules of `sheet` from `current` to `next`, keeping the rules the
 * two share at their start and end, so that the fonts those name are not
 * loaded again. Returns what to pass as `current` next time.
 */
export function syncRules(
  sheet: Pick<CSSStyleSheet, 'insertRule' | 'deleteRule'>,
  current: readonly string[],
  next: readonly string[],
): string[] {
  let head = 0;
  while (
    head < current.length &&
    head < next.length &&
    current[head] === next[head]
  ) {
    head++;
  }
  let tail = 0;
  while (
    tail < current.length - head &&
    tail < next.length - head &&
    current[current.length - 1 - tail] === next[next.length - 1 - tail]
  ) {
    tail++;
  }
  for (let i = current.length - tail - 1; i >= head; i--) {
    sheet.deleteRule(i);
  }
  for (let i = head; i < next.length - tail; i++) {
    try {
      sheet.insertRule(next[i], i);
    } catch {
      sheet.insertRule(PLACEHOLDER_RULE, i);
    }
  }
  return [...next];
}
