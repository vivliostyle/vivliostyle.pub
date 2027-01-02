import { describe, expect, it } from 'vitest';

import {
  addCustomStylesheetEntry,
  CUSTOM_STYLESHEET_PATH,
  FONT_STYLESHEET_PATH,
  findCustomStylesheet,
  findThemePackage,
  insertThemeStylesheetEntry,
  replaceEntryThemePackage,
  resolveUserStylesheetPaths,
  toConfigThemeEntries,
  updateThemeEntries,
} from './config';

const filesOf =
  (...paths: string[]) =>
  (path: string) =>
    paths.includes(path);

describe('resolveUserStylesheetPaths', () => {
  it('reads the legacy single-stylesheet config', () => {
    expect(
      resolveUserStylesheetPaths(
        ['@vivliostyle/theme-base', './style.css'],
        filesOf('style.css'),
      ),
    ).toEqual(['style.css']);
  });

  it('keeps cascade order and skips packages and URLs', () => {
    expect(
      resolveUserStylesheetPaths(
        [
          '@vivliostyle/theme-base',
          './a.css',
          { specifier: 'styles/b.css' },
          'https://example.com/c.css',
          '@vivliostyle/theme-techbook@1.0.0',
          './a.css',
        ],
        filesOf('a.css', 'styles/b.css', 'c.css'),
      ),
    ).toEqual(['a.css', 'styles/b.css']);
  });

  it('accepts a single string or object theme', () => {
    expect(
      resolveUserStylesheetPaths('./custom.css', filesOf('custom.css')),
    ).toEqual(['custom.css']);
    expect(
      resolveUserStylesheetPaths(
        { specifier: './custom.css' },
        filesOf('custom.css'),
      ),
    ).toEqual(['custom.css']);
  });

  it('ignores listed stylesheets that are missing or outside the project', () => {
    expect(
      resolveUserStylesheetPaths(
        ['./missing.css', '../outside.css', '/abs.css'],
        filesOf('outside.css', 'abs.css'),
      ),
    ).toEqual([CUSTOM_STYLESHEET_PATH]);
  });

  it('falls back to the default stylesheet when none is configured', () => {
    expect(resolveUserStylesheetPaths(undefined, filesOf())).toEqual([
      CUSTOM_STYLESHEET_PATH,
    ]);
    expect(
      resolveUserStylesheetPaths('@vivliostyle/theme-base', filesOf()),
    ).toEqual([CUSTOM_STYLESHEET_PATH]);
  });

  it('falls back to a style.css that is there without custom.css', () => {
    expect(resolveUserStylesheetPaths(undefined, filesOf('style.css'))).toEqual(
      ['style.css'],
    );
    expect(
      resolveUserStylesheetPaths(undefined, filesOf('style.css', 'custom.css')),
    ).toEqual(['custom.css']);
  });

  it('keeps a place for hand-written CSS beside the font stylesheet', () => {
    expect(
      resolveUserStylesheetPaths(
        ['@vivliostyle/theme-base', './fonts.css'],
        filesOf('fonts.css'),
      ),
    ).toEqual([FONT_STYLESHEET_PATH, CUSTOM_STYLESHEET_PATH]);
    expect(
      resolveUserStylesheetPaths(
        ['@vivliostyle/theme-base', './fonts.css', './custom.css'],
        filesOf('fonts.css', 'custom.css'),
      ),
    ).toEqual([FONT_STYLESHEET_PATH, 'custom.css']);
  });
});

describe('insertThemeStylesheetEntry', () => {
  it('goes after the packages and before the project stylesheets', () => {
    expect(
      insertThemeStylesheetEntry(
        ['@vivliostyle/theme-base', { specifier: './style.css' }, './b.css'],
        FONT_STYLESHEET_PATH,
      ),
    ).toEqual([
      '@vivliostyle/theme-base',
      './fonts.css',
      { specifier: './style.css' },
      './b.css',
    ]);
  });

  it('goes last when there is no project stylesheet', () => {
    expect(insertThemeStylesheetEntry(undefined, FONT_STYLESHEET_PATH)).toEqual(
      ['./fonts.css'],
    );
    expect(
      insertThemeStylesheetEntry(
        { specifier: '@vivliostyle/theme-base' },
        FONT_STYLESHEET_PATH,
      ),
    ).toEqual([{ specifier: '@vivliostyle/theme-base' }, './fonts.css']);
  });

  it('leaves a listed stylesheet where it is', () => {
    const theme = ['./style.css', 'fonts.css', '@vivliostyle/theme-base'];
    expect(insertThemeStylesheetEntry(theme, FONT_STYLESHEET_PATH)).toEqual(
      theme,
    );
  });

  it('agrees with the entries the theme store writes', () => {
    const paths = [FONT_STYLESHEET_PATH, CUSTOM_STYLESHEET_PATH];
    expect(
      insertThemeStylesheetEntry(
        toConfigThemeEntries('@vivliostyle/theme-base', paths.slice(1)),
        FONT_STYLESHEET_PATH,
      ),
    ).toEqual(toConfigThemeEntries('@vivliostyle/theme-base', paths));
  });
});

describe('toConfigThemeEntries', () => {
  it('lists the theme package before the user stylesheets', () => {
    expect(
      toConfigThemeEntries('@vivliostyle/theme-base', ['style.css', 'a/b.css']),
    ).toEqual(['@vivliostyle/theme-base', './style.css', './a/b.css']);
  });

  it('round-trips through resolveUserStylesheetPaths', () => {
    const paths = ['b.css', 'style.css', 'nested/c.css'];
    expect(
      resolveUserStylesheetPaths(
        toConfigThemeEntries('@vivliostyle/theme-base', paths),
        filesOf(...paths),
      ),
    ).toEqual(paths);
  });
});

describe('findCustomStylesheet', () => {
  it('prefers custom.css to the stylesheets a template lists before it', () => {
    const sheets = [{ path: 'example.css' }, { path: 'custom.css' }];
    expect(findCustomStylesheet(sheets)?.path).toBe('custom.css');
  });

  it('takes the first stylesheet other than the font stylesheet', () => {
    const sheets = [
      { path: FONT_STYLESHEET_PATH },
      { path: 'style.css' },
      { path: 'extra.css' },
    ];
    expect(findCustomStylesheet(sheets)?.path).toBe('style.css');
    expect(findCustomStylesheet([{ path: FONT_STYLESHEET_PATH }])).toBe(
      undefined,
    );
  });
});

const gutenbergAlice = {
  specifier: '@vivliostyle/theme-gutenberg',
  import: 'alice.css',
};

describe('findThemePackage', () => {
  it('reads the package and the stylesheets it is limited to', () => {
    expect(findThemePackage('@vivliostyle/theme-base')).toEqual({
      specifier: '@vivliostyle/theme-base',
      packageName: '@vivliostyle/theme-base',
      importPaths: [],
    });
    expect(findThemePackage([gutenbergAlice, './custom.css'])).toEqual({
      specifier: '@vivliostyle/theme-gutenberg',
      packageName: '@vivliostyle/theme-gutenberg',
      importPaths: ['alice.css'],
    });
    expect(
      findThemePackage({ specifier: 'my-theme@^1.0.0', import: ['a', 'b'] }),
    ).toEqual({
      specifier: 'my-theme@^1.0.0',
      packageName: 'my-theme',
      importPaths: ['a', 'b'],
    });
  });

  it('skips stylesheets, URLs and local directories', () => {
    expect(
      findThemePackage([
        'example.css',
        './style.css',
        'https://example.com/a.css',
        './my-theme',
        '/abs/my-theme',
        'user/repo',
      ]),
    ).toBeUndefined();
    expect(findThemePackage(undefined)).toBeUndefined();
  });
});

describe('addCustomStylesheetEntry', () => {
  it('keeps what a template wrote and adds custom.css last', () => {
    expect(addCustomStylesheetEntry(gutenbergAlice)).toEqual([
      gutenbergAlice,
      './custom.css',
    ]);
    expect(addCustomStylesheetEntry(['my-theme', 'example.css'])).toEqual([
      'my-theme',
      'example.css',
      './custom.css',
    ]);
    expect(addCustomStylesheetEntry(undefined)).toEqual(['./custom.css']);
  });

  it('does not list custom.css twice', () => {
    expect(addCustomStylesheetEntry(['my-theme', 'custom.css'])).toEqual([
      'my-theme',
      'custom.css',
    ]);
  });
});

describe('updateThemeEntries', () => {
  it('leaves the entries of the same package as written', () => {
    const theme = [gutenbergAlice, 'example.css', './custom.css'];
    expect(
      updateThemeEntries(theme, '@vivliostyle/theme-gutenberg', [
        'example.css',
        'custom.css',
      ]),
    ).toEqual(theme);
  });

  it('replaces another package together with its import', () => {
    expect(
      updateThemeEntries(
        [gutenbergAlice, './custom.css'],
        '@vivliostyle/theme-techbook',
        ['custom.css'],
      ),
    ).toEqual(['@vivliostyle/theme-techbook', './custom.css']);
  });

  it('puts a package missing from the config first', () => {
    expect(updateThemeEntries(undefined, 'my-theme', ['style.css'])).toEqual([
      'my-theme',
      './style.css',
    ]);
  });

  it('lists missing stylesheets in order and drops those that are gone', () => {
    expect(
      updateThemeEntries(['my-theme', './gone.css', './b.css'], 'my-theme', [
        'fonts.css',
        'b.css',
        'c.css',
      ]),
    ).toEqual(['my-theme', './fonts.css', './b.css', './c.css']);
  });
});

describe('replaceEntryThemePackage', () => {
  const replace = <T>(entry: T) =>
    replaceEntryThemePackage(entry, '@vivliostyle/theme-gutenberg', 'my-theme');

  it('replaces the package in the entries that are on it', () => {
    expect(
      replace([
        {
          rel: 'cover',
          path: 'cover.md',
          theme: [gutenbergAlice, './styles/cover.css', './custom.css'],
        },
        { path: 'a.md', theme: '@vivliostyle/theme-gutenberg@^2.0.0' },
      ]),
    ).toEqual([
      {
        rel: 'cover',
        path: 'cover.md',
        theme: ['my-theme', './styles/cover.css', './custom.css'],
      },
      { path: 'a.md', theme: 'my-theme' },
    ]);
  });

  it('leaves the other entries as written', () => {
    const entry = [
      'a.md',
      { rel: 'contents' },
      { path: 'b.md', theme: undefined },
      { path: 'c.md', theme: './c.css' },
      { path: 'd.md', theme: ['@vivliostyle/theme-techbook', './d.css'] },
    ];
    expect(replace(entry)).toEqual(entry);
    expect(replace('a.md')).toBe('a.md');
    expect(replace(undefined)).toBeUndefined();
  });
});
