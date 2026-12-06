import { describe, expect, it } from 'vitest';

import { FontCssEditError } from './font-css';
import { readProjectFonts } from './project-fonts';
import { defineCss2Provider } from './provider';
import { isRemovableFace, removeProjectFont } from './remove-project-font';

const provider = defineCss2Provider({
  id: 'example',
  name: 'Example Fonts',
  stylesheetUrl: 'https://fonts.example.test/css2',
  fontOrigins: ['https://files.example.test'],
  features: { variableAxes: true, textSubset: true, unicodeRangeSubsets: true },
});
const providers = [provider];
const path = 'fonts.css';

const read = (css: string, fetched?: Map<string, string>) =>
  readProjectFonts([{ path, css }], {
    providers,
    entryContext: '',
    fetchedStylesheets: fetched,
  });

const familyOf = (css: string, family: string) => {
  const font = read(css).fonts.find((it) => it.family === family);
  if (!font) {
    throw new Error(`No ${family} in the CSS`);
  }
  return font;
};

const twoFamilies = provider.buildStylesheetUrl({
  families: [
    { family: 'Noto Sans JP', axes: ['wght'], tuples: [[400], [700]] },
    { family: 'Roboto', axes: [], tuples: [] },
  ],
  display: 'swap',
});

describe('removeProjectFont', () => {
  it('removes an @font-face rule', () => {
    const css = `@font-face {
  font-family: A;
  src: url(assets/a.woff2);
}

@font-face {
  font-family: B;
  src: url(assets/b.woff2);
}
`;
    const out = removeProjectFont(
      css,
      { kind: 'faces', faces: familyOf(css, 'A').faces },
      { path, readFrom: css, providers },
    );
    expect(out).toBe(`@font-face {
  font-family: B;
  src: url(assets/b.woff2);
}
`);
  });

  it("takes one family out of a provider's stylesheet", () => {
    const css = `@import url("${twoFamilies}");\n`;
    const out = removeProjectFont(
      css,
      { kind: 'faces', faces: familyOf(css, 'Roboto').faces },
      { path, readFrom: css, providers },
    );
    expect(out).toBe(
      '@import url("https://fonts.example.test/css2?family=Noto+Sans+JP:wght@400;700&display=swap");\n',
    );
  });

  it('takes one weight out of a family', () => {
    const css = `@import url("${twoFamilies}");\n`;
    const [, bold] = familyOf(css, 'Noto Sans JP').faces;
    const out = removeProjectFont(
      css,
      { kind: 'faces', faces: [bold] },
      { path, readFrom: css, providers },
    );
    expect(out).toBe(
      '@import url("https://fonts.example.test/css2?family=Noto+Sans+JP:wght@400&family=Roboto&display=swap");\n',
    );
  });

  it('drops the family with the last of its weights', () => {
    const css = `@import url("${twoFamilies}");\n`;
    const out = removeProjectFont(
      css,
      { kind: 'faces', faces: familyOf(css, 'Noto Sans JP').faces },
      { path, readFrom: css, providers },
    );
    expect(out).toBe(
      '@import url("https://fonts.example.test/css2?family=Roboto&display=swap");\n',
    );
  });

  it('drops the @import with the last family it asks for', () => {
    const url = provider.buildStylesheetUrl({
      families: [{ family: 'Roboto', axes: ['wght'], tuples: [[700]] }],
    });
    const css = `@import url("${url}");\n\n@font-face {\n  font-family: A;\n  src: url(a.woff2);\n}\n`;
    const out = removeProjectFont(
      css,
      { kind: 'faces', faces: familyOf(css, 'Roboto').faces },
      { path, readFrom: css, providers },
    );
    expect(out).toBe(
      '@font-face {\n  font-family: A;\n  src: url(a.woff2);\n}\n',
    );
  });

  it('removes the faces of a family from several rules at once', () => {
    const css = `@import url("${twoFamilies}");
@font-face { font-family: "Noto Sans JP"; src: url(a.woff2); unicode-range: U+0-7F; }
@font-face { font-family: Other; src: url(b.woff2); }
`;
    const out = removeProjectFont(
      css,
      { kind: 'faces', faces: familyOf(css, 'Noto Sans JP').faces },
      { path, readFrom: css, providers },
    );
    expect(out).toBe(
      '@import url("https://fonts.example.test/css2?family=Roboto&display=swap");\n@font-face { font-family: Other; src: url(b.woff2); }\n',
    );
  });

  it('removes the @import of a stylesheet of no known provider', () => {
    const url = 'https://kit.test/abc.css';
    const css = `@import "${url}";\n@import url("${twoFamilies}");\n`;
    const [stylesheet] = read(css).stylesheets;
    expect(stylesheet.url).toBe(url);
    const out = removeProjectFont(
      css,
      { kind: 'stylesheet', stylesheet },
      { path, readFrom: css, providers },
    );
    expect(out).toBe(`@import url("${twoFamilies}");\n`);
  });

  it('leaves the faces of a fetched stylesheet to its @import', () => {
    const url = 'https://kit.test/abc.css';
    const css = `@import "${url}";\n`;
    const { fonts } = read(
      css,
      new Map([[url, '@font-face { font-family: Kit; src: url(k.woff2); }']]),
    );
    const [face] = fonts[0].faces;
    expect(isRemovableFace(face)).toBe(false);
    expect(() =>
      removeProjectFont(
        css,
        { kind: 'faces', faces: [face] },
        { path, readFrom: css, providers },
      ),
    ).toThrow(FontCssEditError);
  });

  it('finds nothing once the rule is not where it was read', () => {
    const css = '@font-face { font-family: A; src: url(a.woff2); }\n';
    const { faces } = familyOf(css, 'A');
    const remove = (current: string) => () =>
      removeProjectFont(
        current,
        { kind: 'faces', faces },
        { path, readFrom: css, providers },
      );
    expect(remove(`/* moved */\n${css}`)).toThrow(
      expect.objectContaining({ code: 'not-found' }),
    );
    expect(
      remove('@font-face { font-family: B; src: url(b.woff2); }\n'),
    ).toThrow(expect.objectContaining({ code: 'not-found' }));
    expect(remove(css)).not.toThrow();
  });

  it('removes nothing of another stylesheet', () => {
    const css = '@font-face { font-family: A; src: url(a.woff2); }\n';
    const { fonts } = readProjectFonts([{ path: 'style.css', css }], {
      providers,
      entryContext: '',
    });
    expect(() =>
      removeProjectFont(
        css,
        { kind: 'faces', faces: fonts[0].faces },
        { path, readFrom: css, providers },
      ),
    ).toThrow(expect.objectContaining({ code: 'not-found' }));
  });
});
