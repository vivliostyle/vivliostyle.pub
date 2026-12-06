import { readFileSync } from 'node:fs';
import { describe, expect, expectTypeOf, it } from 'vitest';

import { scanFontCss } from '../libs/fonts/font-css';
import { readProjectFonts } from '../libs/fonts/project-fonts';
import { matchFontProvider } from '../libs/fonts/provider';
import { type FontProviderId, fontProviders } from './font-providers';

describe('fontProviders', () => {
  it('has Google Fonts first', () => {
    const [google] = fontProviders;
    expect(google.id).toBe('google');
    const url =
      'https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;700&display=swap';
    expect(matchFontProvider(fontProviders, url)?.provider).toBe(google);
    expect(
      google.buildStylesheetUrl(
        matchFontProvider(fontProviders, url)?.request ?? { families: [] },
      ),
    ).toBe(url);
  });

  it('declares every origin a stylesheet of Google Fonts points to', () => {
    const css = readFileSync(
      new URL('../libs/fonts/testdata/noto-sans-jp-400.css', import.meta.url),
      'utf8',
    );
    const origins = new Set(
      scanFontCss(css).faces.flatMap((face) =>
        face.src.map((it) => (it.kind === 'url' ? new URL(it.url).origin : '')),
      ),
    );
    expect(
      [...origins].every((it) => fontProviders[0].origins.includes(it)),
    ).toBe(true);
  });

  it('gives ids no two providers share', () => {
    const ids = fontProviders.map((it) => it.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('types provider ids as the ids registered', () => {
    expectTypeOf<FontProviderId>().toEqualTypeOf<'google'>();
    const { fonts, stylesheets } = readProjectFonts([], {
      providers: fontProviders,
      entryContext: '',
    });
    const source = fonts[0]?.faces[0]?.source;
    if (source?.kind === 'provider') {
      expectTypeOf(source.providerId).toEqualTypeOf<'google'>();
    }
    expectTypeOf(stylesheets[0]?.provider?.id).toEqualTypeOf<
      'google' | undefined
    >();
  });
});
