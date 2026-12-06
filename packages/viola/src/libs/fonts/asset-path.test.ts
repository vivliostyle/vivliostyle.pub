import { describe, expect, it } from 'vitest';

import { fontAssetPath, isFontCollectionFilename } from './asset-path';

const pathOf = (
  filename: string,
  {
    existing = [] as string[],
    postScriptName = undefined as string | undefined,
    entryContext = '',
  } = {},
) =>
  fontAssetPath({
    entryContext,
    filename,
    postScriptName,
    format: 'woff2',
    exists: (path) => existing.includes(path),
  });

describe('fontAssetPath', () => {
  it('keeps a safe name as it is, with the extension in lower case', () => {
    expect(pathOf('NotoSerifJP-Bold.OTF')).toBe(
      'assets/fonts/NotoSerifJP-Bold.otf',
    );
  });

  it('puts the fonts under the entry context', () => {
    expect(pathOf('a.ttf', { entryContext: 'src' })).toBe(
      'src/assets/fonts/a.ttf',
    );
  });

  it('replaces what a style sheet would have to escape', () => {
    expect(pathOf('My Font (v2) #1.woff')).toBe(
      'assets/fonts/My-Font-v2-1.woff',
    );
    expect(pathOf('Café Ünïcode.ttf')).toBe('assets/fonts/Cafe-Unicode.ttf');
    expect(pathOf('../../evil.ttf')).toBe('assets/fonts/evil.ttf');
  });

  it('falls back to the PostScript name, then to a fixed name', () => {
    expect(pathOf('游明朝.otf', { postScriptName: 'YuMincho-Regular' })).toBe(
      'assets/fonts/YuMincho-Regular.otf',
    );
    expect(pathOf('游明朝.otf')).toBe('assets/fonts/font.otf');
  });

  it('takes the extension of the format when the name has none it knows', () => {
    expect(pathOf('download')).toBe('assets/fonts/download.woff2');
    expect(pathOf('font.bin')).toBe('assets/fonts/font.woff2');
  });

  it('numbers a name that is taken', () => {
    expect(
      pathOf('a.ttf', {
        existing: ['assets/fonts/a.ttf', 'assets/fonts/a-2.ttf'],
      }),
    ).toBe('assets/fonts/a-3.ttf');
  });
});

describe('isFontCollectionFilename', () => {
  it('tells collections by their extension', () => {
    expect(isFontCollectionFilename('Fonts.TTC')).toBe(true);
    expect(isFontCollectionFilename('Fonts.otc')).toBe(true);
    expect(isFontCollectionFilename('Font.otf')).toBe(false);
  });
});
