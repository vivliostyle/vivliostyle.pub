import { dirname, join, normalize } from 'pathe';

export type StylesheetUrlTarget =
  | { kind: 'absolute'; url: string }
  /** A file of the publication, at `urlPath` from the root of what it serves. */
  | { kind: 'project'; url: string; urlPath: string; path: string }
  /** Resolves against an origin the publication does not control. */
  | { kind: 'root-relative'; url: string }
  /** Climbs above the root of what the publication serves. */
  | { kind: 'outside'; url: string };

const ABSOLUTE_URL = /^(?:[a-z][a-z\d+.-]*:|\/\/)/i;

// The server decodes the path it is asked for, so `a%20b.woff2` names the file `a b.woff2`
function decodeUrlPath(path: string) {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

/**
 * Resolves a URL in a stylesheet of the config's `theme` as `@vivliostyle/cli`
 * serves it. The CLI copies such a stylesheet, unchanged, to where it sits
 * relative to the config, and the files of `entryContext` to the same root.
 * A relative URL thus names a file of `entryContext`, wherever the stylesheet
 * itself sits in the project.
 */
export function resolveStylesheetUrl(
  url: string,
  stylesheetPath: string,
  entryContext: string,
): StylesheetUrlTarget {
  if (ABSOLUTE_URL.test(url)) {
    return { kind: 'absolute', url };
  }
  if (url.startsWith('/')) {
    return { kind: 'root-relative', url };
  }
  const clean = decodeUrlPath(url.replace(/[?#].*$/, ''));
  const urlPath = normalize(join(dirname(stylesheetPath), clean));
  if (clean === '' || urlPath === '..' || urlPath.startsWith('../')) {
    return { kind: 'outside', url };
  }
  return {
    kind: 'project',
    url,
    urlPath,
    path: normalize(join(entryContext || '.', urlPath)),
  };
}
