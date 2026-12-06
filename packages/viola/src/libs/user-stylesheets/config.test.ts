import { describe, expect, it } from 'vitest';

import {
  DEFAULT_USER_STYLESHEET_PATH,
  FONT_STYLESHEET_PATH,
  findCustomStylesheet,
  insertThemeStylesheetEntry,
  resolveUserStylesheetPaths,
  toConfigThemeEntries,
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
    ).toEqual([DEFAULT_USER_STYLESHEET_PATH]);
  });

  it('falls back to the default stylesheet when none is configured', () => {
    expect(resolveUserStylesheetPaths(undefined, filesOf())).toEqual([
      DEFAULT_USER_STYLESHEET_PATH,
    ]);
    expect(
      resolveUserStylesheetPaths('@vivliostyle/theme-base', filesOf()),
    ).toEqual([DEFAULT_USER_STYLESHEET_PATH]);
  });

  it('keeps a place for hand-written CSS beside the font stylesheet', () => {
    expect(
      resolveUserStylesheetPaths(
        ['@vivliostyle/theme-base', './fonts.css'],
        filesOf('fonts.css'),
      ),
    ).toEqual([FONT_STYLESHEET_PATH, DEFAULT_USER_STYLESHEET_PATH]);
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
    const paths = [FONT_STYLESHEET_PATH, DEFAULT_USER_STYLESHEET_PATH];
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
