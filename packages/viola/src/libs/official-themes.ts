import * as v from 'valibot';

export interface OfficialThemeTemplate {
  id: string;
  name: string;
  /** Directory of the template in the package's tarball. */
  path: string;
}

export interface OfficialTheme {
  version: string;
  title: string;
  description: { en: string; ja: string };
  templates: readonly OfficialThemeTemplate[];
  /** Path on the app's origin. */
  thumbnail: string;
}

/** Keyed by package name, in the order the themes are listed in. */
export type OfficialThemeCatalog = Readonly<Record<string, OfficialTheme>>;

export const OFFICIAL_THEME_PREFIX = '@vivliostyle/theme-';

const TemplateSourceSchema = v.pipe(
  v.string(),
  // The CLI also takes a repository here, which the tarball does not hold
  v.regex(/^\.(?:\/(?!\.\.?(?:\/|$))[^/\\]+)+\/?$/),
  v.transform((source) => source.replace(/^\.\/|\/$/g, '')),
);

const OfficialThemePackageSchema = v.object({
  name: v.pipe(
    v.string(),
    v.startsWith(OFFICIAL_THEME_PREFIX),
    v.regex(/^@vivliostyle\/[a-z0-9-]+$/),
  ),
  version: v.string(),
  description: v.string(),
  vivliostyle: v.object({
    theme: v.object({
      name: v.string(),
      i18n: v.object({ ja: v.object({ description: v.string() }) }),
    }),
    template: v.optional(
      v.record(
        v.string(),
        v.object({ name: v.string(), source: TemplateSourceSchema }),
      ),
      {},
    ),
  }),
});

/** Reads the `package.json` of a version, as the npm registry gives it. */
export function normalizeOfficialTheme(
  packageJson: unknown,
): [packageName: string, theme: OfficialTheme] {
  const { name, version, description, vivliostyle } = v.parse(
    OfficialThemePackageSchema,
    packageJson,
  );
  return [
    name,
    {
      version,
      title: vivliostyle.theme.name,
      description: {
        en: description,
        ja: vivliostyle.theme.i18n.ja.description,
      },
      templates: Object.entries(vivliostyle.template).map(
        ([id, { name, source }]) => ({ id, name, path: source }),
      ),
      thumbnail: `/_theme-thumbnails/${name.slice(OFFICIAL_THEME_PREFIX.length)}.webp`,
    },
  ];
}

/**
 * Keeps the order of the previous catalog, which may be arranged by hand, and
 * puts new themes after it by name.
 */
export function mergeOfficialThemes(
  previous: OfficialThemeCatalog,
  themes: readonly (readonly [string, OfficialTheme])[],
): OfficialThemeCatalog {
  const found = new Map(themes);
  const missing = Object.keys(previous).filter((name) => !found.has(name));
  if (missing.length > 0) {
    throw new Error(`Themes of the catalog not found: ${missing.join(', ')}`);
  }
  const added = [...found.keys()].filter((name) => !(name in previous)).sort();
  return Object.fromEntries(
    [...Object.keys(previous), ...added].map((name) => [
      name,
      found.get(name) as OfficialTheme,
    ]),
  );
}
