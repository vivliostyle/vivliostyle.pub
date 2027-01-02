import { type FontCss, scanFontCss } from './font-css';

/** The stylesheet an `@import` of the project names is at depth 0. */
export const MAX_IMPORT_DEPTH = 4;
/** Stylesheets fetched for one `@import` of the project, the one it names included. */
export const MAX_IMPORTED_STYLESHEETS = 32;

const FETCHABLE_STYLESHEET = /^(?:https:|data:|\/\/)/i;

export const isFetchableStylesheetUrl = (url: string) =>
  FETCHABLE_STYLESHEET.test(url);

export interface ImportedStylesheet {
  /** What URLs in the stylesheet are relative to. */
  baseUrl: string;
  css: string;
  scanned: FontCss;
}

export type StylesheetTreeFailure = { url: string } & (
  | { kind: 'fetch'; error: unknown }
  | { kind: 'unsupported-scheme' }
  /** Left out, as the stylesheets before it reached the depth or the number read at most. */
  | { kind: 'limit' }
);

export interface StylesheetTree {
  /** In cascade order: a stylesheet comes after those it imports. */
  sheets: ImportedStylesheet[];
  failures: StylesheetTreeFailure[];
}

interface Node {
  url: string;
  baseUrl: string;
  sheet?: ImportedStylesheet;
  children: Node[];
}

// A protocol-relative URL is no base URL; the app's document is always HTTPS
const baseUrlOf = (url: string) =>
  url.startsWith('//') ? `https:${url}` : url;

function resolveUrl(url: string, baseUrl: string) {
  try {
    return new URL(url, baseUrl).href;
  } catch {
    return undefined;
  }
}

/**
 * Fetches the external stylesheet at `url` with those it imports, each once.
 * Goes level by level, so that what the limits leave out does not depend on
 * which response comes first.
 */
export async function loadStylesheetTree(
  url: string,
  load: (url: string) => Promise<string>,
): Promise<StylesheetTree> {
  const failures: StylesheetTreeFailure[] = [];
  const baseUrl = baseUrlOf(url);
  const root: Node = { url, baseUrl, children: [] };
  const seen = new Set([resolveUrl(baseUrl, baseUrl) ?? baseUrl]);
  let count = 0;

  let level = [root];
  for (let depth = 0; level.length > 0; depth++) {
    const fetched = level.filter((node) => {
      if (!isFetchableStylesheetUrl(node.url)) {
        failures.push({ url: node.url, kind: 'unsupported-scheme' });
        return false;
      }
      if (depth > MAX_IMPORT_DEPTH || count >= MAX_IMPORTED_STYLESHEETS) {
        failures.push({ url: node.url, kind: 'limit' });
        return false;
      }
      count++;
      return true;
    });
    const results = await Promise.allSettled(
      fetched.map((node) => load(node.url)),
    );
    level = [];
    for (const [i, result] of results.entries()) {
      const node = fetched[i];
      if (result.status === 'rejected') {
        failures.push({ url: node.url, kind: 'fetch', error: result.reason });
        continue;
      }
      const scanned = scanFontCss(result.value);
      node.sheet = { baseUrl: node.baseUrl, css: result.value, scanned };
      for (const { url: written, effective } of scanned.imports) {
        const resolved = effective
          ? resolveUrl(written, node.baseUrl)
          : undefined;
        if (resolved && !seen.has(resolved)) {
          seen.add(resolved);
          const child: Node = {
            url: resolved,
            baseUrl: resolved,
            children: [],
          };
          node.children.push(child);
          level.push(child);
        }
      }
    }
  }

  const inCascadeOrder = ({ sheet, children }: Node): ImportedStylesheet[] => [
    ...children.flatMap(inCascadeOrder),
    ...(sheet ? [sheet] : []),
  ];
  return { sheets: inCascadeOrder(root), failures };
}
