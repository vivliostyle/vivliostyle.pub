import { isSafeDeclarationValue } from '../css/scanner';
import {
  resolveStylesheetUrl,
  type StylesheetUrlTarget,
} from '../user-stylesheets/url';
import {
  type FontCss,
  type FontFaceDescriptor,
  type FontSrcEntry,
  scanFontCss,
  serializeFontFamily,
  serializeFontSrc,
} from './font-css';
import {
  isFetchableStylesheetUrl,
  loadStylesheetTree,
} from './stylesheet-tree';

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
  | 'outside'
  /** Only stylesheets served over HTTPS, or written in a `data:` URL, are fetched. */
  | 'unsupported-scheme';

export type UnresolvedFontRule = {
  sheet: HostFontSheetRef;
  kind: 'import' | 'font-face';
  /** Source range of the rule in its stylesheet. */
  start: number;
  end: number;
} & (
  | { reason: UnresolvedFontReason; url: string }
  /** The app's own text uses a family of the name, which the face would replace. */
  | { reason: 'reserved-family'; family: string }
);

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
  /** Families the app's own text uses, which the project must not replace. */
  reservedFamilies?: readonly string[];
}

const ABSOLUTE_URL = /^(?:[a-z][a-z\d+.-]*:|\/\/)/i;
const DESCRIPTOR_NAME = /^[a-z][a-z-]*$/;

// Looser than CSS's matching, so that no spelling of a reserved name gets through
const familyKey = (family: string) =>
  family.trim().replace(/\s+/g, ' ').toLowerCase();

const familySet = (families: readonly string[] = []) =>
  new Set(families.map(familyKey));

/** Reads the names of a `font-family` value; generic families come as written. */
export function parseFontFamilyList(value: string): string[] {
  const names: string[] = [];
  for (const match of value.matchAll(
    /"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'|([^,"']+)/g,
  )) {
    const name = (match[1] ?? match[2] ?? match[3] ?? '')
      .replace(/\\(.)/g, '$1')
      .replace(/\s+/g, ' ')
      .trim();
    if (name) {
      names.push(name);
    }
  }
  return names;
}

/** `undefined` when the rule would not stay a single `@font-face` rule. */
function formatFontFace(
  family: string,
  src: readonly FontSrcEntry[],
  descriptors: Record<string, FontFaceDescriptor>,
): string | undefined {
  let srcValue: string;
  try {
    srcValue = serializeFontSrc(src);
  } catch {
    return undefined;
  }
  if (!isSafeDeclarationValue(srcValue)) {
    return undefined;
  }
  const declarations = [
    `font-family:${serializeFontFamily(family)}`,
    `src:${srcValue}`,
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
  { entryContext, assetUrl, reservedFamilies }: HostFontOptions,
): HostFontRules {
  const reserved = familySet(reservedFamilies);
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
      if (target.kind === 'absolute' && isFetchableStylesheetUrl(url)) {
        parts.push({ kind: 'stylesheet', url });
      } else {
        const reason =
          target.kind === 'absolute'
            ? 'unsupported-scheme'
            : target.kind === 'project'
              ? 'local-import'
              : target.kind;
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
      if (reserved.has(familyKey(face.family))) {
        unresolved.push({
          sheet: ref,
          kind: 'font-face',
          start: face.start,
          end: face.end,
          reason: 'reserved-family',
          family: face.family,
        });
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
      const css =
        src.length > 0
          ? formatFontFace(face.family, src, face.descriptors)
          : undefined;
      if (css) {
        parts.push({ kind: 'font-face', css });
      }
    }
  }
  return { parts, assets: [...assets], unresolved };
}

/**
 * Writes the `@font-face` rules of an external stylesheet anew, with URLs
 * resolved against where it was fetched from.
 */
export function readExternalFontCss(
  { faces: scannedFaces }: Pick<FontCss, 'faces'>,
  baseUrl: string,
  reservedFamilies?: readonly string[],
): { faces: string[]; reserved: string[] } {
  const reservedSet = familySet(reservedFamilies);
  const reserved: string[] = [];
  const faces = scannedFaces.flatMap((face) => {
    if (face.family && reservedSet.has(familyKey(face.family))) {
      reserved.push(face.family);
      return [];
    }
    const src = face.src.flatMap((entry): FontSrcEntry[] => {
      if (entry.kind === 'local') {
        return [entry];
      }
      try {
        return [{ ...entry, url: new URL(entry.url, baseUrl).href }];
      } catch {
        return [];
      }
    });
    const formatted =
      face.family && src.length > 0
        ? formatFontFace(face.family, src, face.descriptors)
        : undefined;
    return formatted ? [formatted] : [];
  });
  return { faces, reserved };
}

export type HostFontStylesheetFailure = {
  /** The stylesheet the project imports; `url` itself, or what imports it. */
  root: string;
  url: string;
} & (
  | { kind: 'fetch'; message: string }
  | { kind: 'unsupported-scheme' | 'limit' }
);

export interface HostFontReservedFace {
  /** The stylesheet the project imports that brings the face in. */
  url: string;
  family: string;
}

export interface ComposedHostFontRules {
  rules: string[];
  /** The content of each external stylesheet read, in cascade order with those it imports, by the URL the project names it by. */
  fetched: Record<string, string[]>;
  failures: HostFontStylesheetFailure[];
  /** Faces of external stylesheets left out for their family, as `reserved-family` is for the project's own. */
  reserved: HostFontReservedFace[];
}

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
  { reservedFamilies }: { reservedFamilies?: readonly string[] } = {},
): Promise<ComposedHostFontRules> {
  const roots = new Set(
    parts.flatMap((part) => (part.kind === 'stylesheet' ? [part.url] : [])),
  );
  const trees = await Promise.all(
    [...roots].map(
      async (root) => [root, await loadStylesheetTree(root, load)] as const,
    ),
  );
  const fetched: Record<string, string[]> = {};
  const failures: HostFontStylesheetFailure[] = [];
  const reserved: HostFontReservedFace[] = [];
  const facesByRoot = new Map<string, string[]>();
  for (const [root, tree] of trees) {
    if (tree.sheets.length > 0) {
      fetched[root] = tree.sheets.map((it) => it.css);
    }
    for (const failure of tree.failures) {
      const { url } = failure;
      failures.push(
        failure.kind === 'fetch'
          ? { root, url, kind: 'fetch', message: messageOf(failure.error) }
          : { root, url, kind: failure.kind },
      );
    }
    const reads = tree.sheets.map(({ scanned, baseUrl }) =>
      readExternalFontCss(scanned, baseUrl, reservedFamilies),
    );
    for (const family of reads.flatMap((it) => it.reserved)) {
      reserved.push({ url: root, family });
    }
    facesByRoot.set(
      root,
      reads.flatMap((it) => it.faces),
    );
  }
  return {
    rules: parts.flatMap((part) =>
      part.kind === 'font-face'
        ? [part.css]
        : (facesByRoot.get(part.url) ?? []),
    ),
    fetched,
    failures,
    reserved,
  };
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
