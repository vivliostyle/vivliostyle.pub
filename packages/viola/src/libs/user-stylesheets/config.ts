import { normalize } from 'pathe';

export const DEFAULT_USER_STYLESHEET_PATH = 'style.css';
/** Kept apart from the hand-written CSS: `@import` must come first, and a family can take a hundred rules. */
export const FONT_STYLESHEET_PATH = 'fonts.css';

type ThemeEntry = string | { readonly specifier: string };

export type ConfigTheme = ThemeEntry | readonly ThemeEntry[] | undefined;

function toProjectPath(specifier: string): string | undefined {
  if (!specifier.endsWith('.css') || /^[a-z][a-z0-9+.-]*:/i.test(specifier)) {
    return;
  }
  const path = normalize(specifier);
  if (path.startsWith('/') || path.startsWith('../')) {
    return;
  }
  return path;
}

/**
 * Mirrors how `@vivliostyle/cli` tells a local stylesheet from a package:
 * a `.css` specifier that exists as a file relative to the config is a file
 * theme, anything else is resolved as a package or URL.
 */
export function resolveUserStylesheetPaths(
  theme: ConfigTheme,
  isProjectFile: (path: string) => boolean,
): string[] {
  const entries = theme === undefined ? [] : [theme].flat();
  const paths: string[] = [];
  for (const entry of entries) {
    const path = toProjectPath(
      typeof entry === 'string' ? entry : entry.specifier,
    );
    if (path && isProjectFile(path) && !paths.includes(path)) {
      paths.push(path);
    }
  }
  // The font stylesheet alone leaves nowhere to write CSS by hand
  return paths.some((path) => path !== FONT_STYLESHEET_PATH)
    ? paths
    : [...paths, DEFAULT_USER_STYLESHEET_PATH];
}

/** The stylesheet written by hand, which the custom CSS pane edits. */
export function findCustomStylesheet<T extends { readonly path: string }>(
  stylesheets: readonly T[],
): T | undefined {
  return stylesheets.find((it) => it.path !== FONT_STYLESHEET_PATH);
}

/**
 * Adds `path` to the config's `theme` ahead of the project stylesheets, after
 * the theme packages, unless it is listed already.
 */
export function insertThemeStylesheetEntry<T extends ThemeEntry>(
  theme: T | readonly T[] | undefined,
  path: string,
): (T | string)[] {
  const entries: (T | string)[] =
    theme === undefined ? [] : ([] as T[]).concat(theme);
  const pathOf = (entry: T | string) =>
    toProjectPath(typeof entry === 'string' ? entry : entry.specifier);
  if (entries.some((entry) => pathOf(entry) === path)) {
    return entries;
  }
  const index = entries.findIndex((entry) => pathOf(entry) !== undefined);
  return entries.toSpliced(
    index === -1 ? entries.length : index,
    0,
    `./${path}`,
  );
}

export function toConfigThemeEntries(
  packageName: string,
  stylesheetPaths: readonly string[],
): string[] {
  return [packageName, ...stylesheetPaths.map((path) => `./${path}`)];
}
