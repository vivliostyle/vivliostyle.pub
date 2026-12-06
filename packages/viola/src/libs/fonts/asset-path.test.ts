import { describe, expect, it } from 'vitest';

import { fontAssetFilename, isFontCollectionFilename } from './asset-path';

const nameOf = (filename: string, postScriptName?: string) =>
  fontAssetFilename({ filename, postScriptName, format: 'woff2' });

describe('fontAssetFilename', () => {
  it('keeps a safe name as it is, with the extension in lower case', () => {
    expect(nameOf('NotoSerifJP-Bold.OTF')).toBe('NotoSerifJP-Bold.otf');
  });

  it('replaces what a style sheet would have to escape', () => {
    expect(nameOf('My Font (v2) #1.woff')).toBe('My-Font-v2-1.woff');
    expect(nameOf('Café Ünïcode.ttf')).toBe('Cafe-Unicode.ttf');
    expect(nameOf('../../evil.ttf')).toBe('evil.ttf');
  });

  it('falls back to the PostScript name, then to a fixed name', () => {
    expect(nameOf('游明朝.otf', 'YuMincho-Regular')).toBe(
      'YuMincho-Regular.otf',
    );
    expect(nameOf('游明朝.otf')).toBe('font.otf');
  });

  it('takes the extension of the format when the name has none it knows', () => {
    expect(nameOf('download')).toBe('download.woff2');
    expect(nameOf('font.bin')).toBe('font.woff2');
  });
});

describe('isFontCollectionFilename', () => {
  it('tells collections by their extension', () => {
    expect(isFontCollectionFilename('Fonts.TTC')).toBe(true);
    expect(isFontCollectionFilename('Fonts.otc')).toBe(true);
    expect(isFontCollectionFilename('Font.otf')).toBe(false);
  });
});
