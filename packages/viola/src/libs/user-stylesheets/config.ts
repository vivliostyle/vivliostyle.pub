import { normalize } from 'pathe';

/** Where a new project keeps its hand-written CSS. The basic template ships one. */
export const CUSTOM_STYLESHEET_PATH = 'custom.css';
/** @deprecated Read only for projects made before `custom.css`; support for it will be removed. */
const LEGACY_CUSTOM_STYLESHEET_PATH = 'style.css';
/** Kept apart from the hand-written CSS: `@import` must come first, and a family can take a hundred rules. */
export const FONT_STYLESHEET_PATH = 'fonts.css';

type ThemeEntry =
  | string
  | {
      readonly specifier: string;
      readonly import?: string | readonly string[];
    };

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
  if (paths.some((path) => path !== FONT_STYLESHEET_PATH)) {
    return paths;
  }
  const useLegacy =
    !isProjectFile(CUSTOM_STYLESHEET_PATH) &&
    isProjectFile(LEGACY_CUSTOM_STYLESHEET_PATH);
  return [
    ...paths,
    useLegacy ? LEGACY_CUSTOM_STYLESHEET_PATH : CUSTOM_STYLESHEET_PATH,
  ];
}

/**
 * The stylesheet written by hand, which the custom CSS pane edits. A template
 * may list stylesheets of its own before it.
 */
export function findCustomStylesheet<T extends { readonly path: string }>(
  stylesheets: readonly T[],
): T | undefined {
  return (
    stylesheets.find((it) => it.path === CUSTOM_STYLESHEET_PATH) ??
    stylesheets.find((it) => it.path !== FONT_STYLESHEET_PATH)
  );
}

function listEntries<T extends ThemeEntry>(
  theme: T | readonly T[] | undefined,
): (T | string)[] {
  return theme === undefined ? [] : ([] as T[]).concat(theme);
}

function specifierOf(entry: ThemeEntry): string {
  return typeof entry === 'string' ? entry : entry.specifier;
}

function stylesheetPathOf(entry: ThemeEntry): string | undefined {
  return toProjectPath(specifierOf(entry));
}

function packageNameOf(entry: ThemeEntry): string | undefined {
  if (stylesheetPathOf(entry) !== undefined) {
    return;
  }
  return specifierOf(entry).match(
    /^((?:@[^/@:]+\/)?[^/@:.][^/@:]*)(?:@[^/:]+)?$/,
  )?.[1];
}

export interface ThemePackageEntry {
  specifier: string;
  packageName: string;
  /** The stylesheets of the package used in place of its default one. */
  importPaths: string[];
}

/** The theme package of the config's `theme`: the first one it lists. */
export function findThemePackage(
  theme: ConfigTheme,
): ThemePackageEntry | undefined {
  for (const entry of listEntries<ThemeEntry>(theme)) {
    const packageName = packageNameOf(entry);
    if (packageName) {
      return {
        specifier: specifierOf(entry),
        packageName,
        importPaths:
          typeof entry === 'string' || !entry.import
            ? []
            : [entry.import].flat(),
      };
    }
  }
}

/**
 * Makes `packageName` the theme package of the config's `theme` and lists the
 * project stylesheets, in the order given where they are not listed yet. An
 * entry of the same package stays as written, since it may pick stylesheets
 * of the package with `import`.
 */
export function updateThemeEntries<T extends ThemeEntry>(
  theme: T | readonly T[] | undefined,
  packageName: string,
  stylesheetPaths: readonly string[],
): (T | string)[] {
  const entries = listEntries(theme).filter((entry) => {
    const path = stylesheetPathOf(entry);
    return path === undefined || stylesheetPaths.includes(path);
  });
  const index = entries.findIndex((entry) => packageNameOf(entry));
  if (index === -1) {
    entries.unshift(packageName);
  } else if (packageNameOf(entries[index]) !== packageName) {
    entries[index] = packageName;
  }
  let insertAt = entries.length;
  for (const path of stylesheetPaths.toReversed()) {
    const listed = entries.findIndex(
      (entry) => stylesheetPathOf(entry) === path,
    );
    if (listed === -1) {
      entries.splice(insertAt, 0, `./${path}`);
    } else {
      insertAt = listed;
    }
  }
  return entries;
}

/**
 * Follows a change of the book's theme package in the entries that specify a
 * theme of their own, as a cover does. An entry on another package keeps it.
 */
export function replaceEntryThemePackage<T>(
  entry: T,
  from: string,
  to: string,
): T {
  if (Array.isArray(entry)) {
    return entry.map((it) => replaceEntryThemePackage(it, from, to)) as T;
  }
  if (typeof entry !== 'object' || entry === null || !('theme' in entry)) {
    return entry;
  }
  const replace = (theme: ThemeEntry) =>
    packageNameOf(theme) === from ? to : theme;
  const theme = entry.theme as ConfigTheme;
  if (theme === undefined) {
    return entry;
  }
  return {
    ...entry,
    theme: Array.isArray(theme)
      ? theme.map(replace)
      : replace(theme as ThemeEntry),
  };
}

/** Adds the stylesheet for hand-written CSS last, so that it wins over the template's own. */
export function addCustomStylesheetEntry<T extends ThemeEntry>(
  theme: T | readonly T[] | undefined,
): (T | string)[] {
  const entries = listEntries(theme);
  return entries.some(
    (entry) => stylesheetPathOf(entry) === CUSTOM_STYLESHEET_PATH,
  )
    ? entries
    : [...entries, `./${CUSTOM_STYLESHEET_PATH}`];
}

/**
 * Adds `path` to the config's `theme` ahead of the project stylesheets, after
 * the theme packages, unless it is listed already.
 */
export function insertThemeStylesheetEntry<T extends ThemeEntry>(
  theme: T | readonly T[] | undefined,
  path: string,
): (T | string)[] {
  const entries = listEntries(theme);
  if (entries.some((entry) => stylesheetPathOf(entry) === path)) {
    return entries;
  }
  const index = entries.findIndex(
    (entry) => stylesheetPathOf(entry) !== undefined,
  );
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
