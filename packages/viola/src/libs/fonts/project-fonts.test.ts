import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { addFontCopy, addFontFace, FontCssEditError } from './font-css';
import {
  isEditableFace,
  isMovableFace,
  isRemovableFace,
  readProjectFonts,
  removeProjectFont,
  swapProjectFontFaces,
  updateProjectFontFace,
} from './project-fonts';
import { defineCss2Provider } from './provider';
import { copyFontFaces } from './provider-copy';
import { intersectRanges, parseUnicodeRange } from './unicode-range';

const notoSansJp = readFileSync(
  new URL('./testdata/noto-sans-jp-400.css', import.meta.url),
  'utf8',
);

const provider = defineCss2Provider({
  id: 'example',
  name: 'Example Fonts',
  stylesheetUrl: 'https://fonts.example.test/css2',
  fontOrigins: ['https://files.example.test'],
  features: { variableAxes: true, textSubset: true, unicodeRangeSubsets: true },
});
const providers = [provider];

const path = 'fonts.css';

const read = (css: string, fetched?: Map<string, string[]>) =>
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

describe('readProjectFonts', () => {
  it('reads the families of a provider from its URL', () => {
    const url = provider.buildStylesheetUrl({
      families: [
        {
          family: 'Noto Sans JP',
          axes: ['wght'],
          tuples: [[400], [700]],
        },
        { family: 'Roboto', axes: [], tuples: [] },
      ],
      display: 'swap',
    });
    const css = `@import url("${url}");\n`;
    const { fonts, stylesheets } = readProjectFonts(
      [{ path: 'fonts.css', css }],
      { providers, entryContext: '' },
    );
    const rule = {
      path: 'fonts.css',
      kind: 'import',
      start: 0,
      end: css.length - 1,
    };
    const source = { kind: 'provider', providerId: 'example', url };
    expect(fonts).toEqual([
      {
        family: 'Noto Sans JP',
        faces: [
          {
            family: 'Noto Sans JP',
            source,
            rule,
            descriptors: { 'font-style': 'normal', 'font-weight': '400' },
            tuple: [400],
          },
          {
            family: 'Noto Sans JP',
            source,
            rule,
            descriptors: { 'font-style': 'normal', 'font-weight': '700' },
            tuple: [700],
          },
        ],
      },
      {
        family: 'Roboto',
        faces: [
          {
            family: 'Roboto',
            source,
            rule,
            descriptors: { 'font-style': 'normal', 'font-weight': '400' },
          },
        ],
      },
    ]);
    expect(stylesheets).toEqual([
      {
        url,
        rule,
        effective: true,
        provider: {
          id: 'example',
          request: provider.parseStylesheetUrl(url),
        },
      },
    ]);
  });

  it('tells assets, device fonts and other files apart', () => {
    const css = `
@font-face { font-family: Asset; src: local(Asset), url(../assets/a.woff2?v=1) format("woff2"); font-weight: 700; }
@font-face { font-family: Device; src: local("Device Font"); }
@font-face { font-family: Remote; src: url(https://cdn.test/r.woff2); }
@font-face { font-family: Outside; src: url(../../r.woff2); }
@font-face { font-family: "No source"; }
@font-face { src: url(no-family.woff2); }
`;
    const { fonts } = readProjectFonts([{ path: 'styles/fonts.css', css }], {
      providers,
      entryContext: '',
    });
    expect(
      fonts.map(({ family, faces }) => [family, faces.map((it) => it.source)]),
    ).toEqual([
      ['Asset', [{ kind: 'asset', path: 'assets/a.woff2' }]],
      ['Device', [{ kind: 'local', name: 'Device Font' }]],
      ['Remote', [{ kind: 'external', url: 'https://cdn.test/r.woff2' }]],
      ['Outside', [{ kind: 'external', url: '../../r.woff2' }]],
    ]);
    expect(fonts[0].faces[0].descriptors).toEqual({ 'font-weight': '700' });
    expect(fonts[0].faces[0].rule).toEqual({
      path: 'styles/fonts.css',
      kind: 'font-face',
      start: css.indexOf('@font-face'),
      end: css.indexOf('}') + 1,
    });
  });

  it('lists a face by the sources CSS leaves out of it', () => {
    const css = `
@font-face { font-family: Broken; src: url(assets/a.woff2) tech(variation); }
@font-face { font-family: Mixed; src: local(Mixed), url(assets/b.woff2) format(woff2, woff); }
`;
    expect(
      read(css).fonts.map(({ family, faces }) => [
        family,
        faces.map((it) => it.source),
      ]),
    ).toEqual([
      ['Broken', [{ kind: 'asset', path: 'assets/a.woff2' }]],
      ['Mixed', [{ kind: 'asset', path: 'assets/b.woff2' }]],
    ]);
  });

  it('reads relative URLs as names of files of the entry context', () => {
    const css = `
@font-face { font-family: Asset; src: url("assets/fonts/a.woff2"); }
@font-face { font-family: Doubled; src: url("drafts/assets/fonts/b.woff2"); }
`;
    const { fonts } = readProjectFonts([{ path: 'fonts.css', css }], {
      providers,
      entryContext: 'drafts',
    });
    expect(fonts.map((it) => it.faces[0].source)).toEqual([
      { kind: 'asset', path: 'drafts/assets/fonts/a.woff2' },
      { kind: 'asset', path: 'drafts/drafts/assets/fonts/b.woff2' },
    ]);
  });

  it('reads an unknown stylesheet once it is fetched', () => {
    const url = 'https://kit.test/abc.css';
    const css = `@import "${url}";\n@import "local.css";\n`;
    const unfetched = readProjectFonts([{ path: 'fonts.css', css }], {
      providers,
      entryContext: '',
    });
    expect(unfetched.fonts).toEqual([]);
    expect(unfetched.stylesheets.map((it) => it.url)).toEqual([url]);

    const { fonts } = readProjectFonts([{ path: 'fonts.css', css }], {
      providers,
      entryContext: '',
      fetchedStylesheets: new Map([[url, [notoSansJp]]]),
    });
    expect(fonts).toHaveLength(1);
    expect(fonts[0].family).toBe('Noto Sans JP');
    expect(fonts[0].faces).toHaveLength(1);
    expect(fonts[0].faces[0].subsets).toBe(124);
    expect(fonts[0].faces[0]).toMatchObject({
      source: { kind: 'external', url },
      rule: { path: 'fonts.css', kind: 'import', start: 0 },
      descriptors: { 'font-weight': '400', 'font-display': 'swap' },
    });
  });

  it('reads the subsets a fetched stylesheet splits a face into as one face', () => {
    const url = 'https://kit.test/abc.css';
    const face = (descriptors: string, family = 'Kit') =>
      `@font-face { font-family: ${family}; src: url(k.woff2); ${descriptors} }`;
    const { fonts } = read(
      `@import "${url}";`,
      new Map([
        [
          url,
          // Those of one face may come from stylesheets it imports
          [
            face('font-weight: 400; unicode-range: U+0-FF;'),
            face('font-weight: 700; unicode-range: U+0-FF;'),
            face('unicode-range: U+100-1FF, U+3000; font-weight: 400;', 'kit'),
            face('font-weight: 700;'),
            face('font-style: italic; unicode-range: U+0-FF, oops;'),
          ],
        ],
      ]),
    );
    expect(fonts).toHaveLength(1);
    expect(fonts[0].faces.map((it) => it.descriptors)).toEqual([
      { 'font-weight': '400', 'unicode-range': 'U+0000-01FF, U+3000' },
      { 'font-weight': '700' },
      { 'font-style': 'italic', 'unicode-range': 'U+0-FF, oops' },
    ]);
    expect(fonts[0].faces.map((it) => it.subsets)).toEqual([2, 2, undefined]);
  });

  it('merges however many subsets the stylesheets it imports have', () => {
    const url = 'https://kit.test/abc.css';
    const count = 500;
    const css =
      '@font-face{font-family:K;src:url(k);unicode-range:U+41}'.repeat(count);
    const [font] = read(
      `@import "${url}";`,
      new Map([[url, Array(300).fill(css)]]),
    ).fonts;
    expect(font.faces).toMatchObject([
      { subsets: count * 300, descriptors: { 'unicode-range': 'U+0041' } },
    ]);
  }, 30_000);

  it("keeps the subsets in the project's own CSS apart", () => {
    const css = `@font-face { font-family: A; src: url(a.woff2); unicode-range: U+0-FF; }
@font-face { font-family: A; src: url(b.woff2); unicode-range: U+100-1FF; }`;
    expect(familyOf(css, 'A').faces).toHaveLength(2);
  });

  it('gathers a family across stylesheets regardless of case', () => {
    const { fonts } = readProjectFonts(
      [
        {
          path: 'fonts.css',
          css: `@import url("https://fonts.example.test/css2?family=Noto+Serif+JP");\n${notoSansJp}`,
        },
        {
          path: 'style.css',
          css: '@font-face { font-family: "noto sans jp"; src: url(assets/extra.woff2); unicode-range: U+E000-F8FF; }',
        },
      ],
      { providers, entryContext: '' },
    );
    expect(fonts.map((it) => [it.family, it.faces.length])).toEqual([
      ['Noto Serif JP', 1],
      ['Noto Sans JP', 125],
    ]);
    expect(fonts[1].faces.at(-1)?.source).toEqual({
      kind: 'asset',
      path: 'assets/extra.woff2',
    });
  });

  it('lists an import CSS ignores without taking fonts from it', () => {
    const url = 'https://fonts.example.test/css2?family=Late';
    const { fonts, stylesheets } = readProjectFonts(
      [{ path: 'style.css', css: `.a {}\n@import url("${url}");` }],
      { providers, entryContext: '' },
    );
    expect(fonts).toEqual([]);
    expect(stylesheets).toMatchObject([{ url, effective: false }]);
  });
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
      new Map([[url, ['@font-face { font-family: Kit; src: url(k.woff2); }']]]),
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

describe('updateProjectFontFace and swapProjectFontFaces', () => {
  const css = `@import url("${twoFamilies}");
@font-face { font-family: A; src: url(a.woff2); }
@font-face { font-family: A; src: url(kana.woff2); unicode-range: U+3041-30FF; }
`;

  it("edits the descriptors of a face's rule", () => {
    const [, kana] = familyOf(css, 'A').faces;
    const out = updateProjectFontFace(
      css,
      kana,
      { descriptors: { 'unicode-range': 'U+3041-3096', 'font-weight': '700' } },
      { path, readFrom: css },
    );
    expect(familyOf(out, 'A').faces[1].descriptors).toEqual({
      'unicode-range': 'U+3041-3096',
      'font-weight': '700',
    });
  });

  it('swaps the rules of two faces', () => {
    const [base, kana] = familyOf(css, 'A').faces;
    const out = swapProjectFontFaces(css, base, kana, { path, readFrom: css });
    expect(familyOf(out, 'A').faces.map((it) => it.source)).toEqual([
      { kind: 'asset', path: 'kana.woff2' },
      { kind: 'asset', path: 'a.woff2' },
    ]);
  });

  it("refuses faces of a provider's stylesheet and rules that moved", () => {
    const [notoRegular] = familyOf(css, 'Noto Sans JP').faces;
    expect(isEditableFace(notoRegular)).toBe(false);
    expect(() =>
      updateProjectFontFace(
        css,
        notoRegular,
        { descriptors: { 'font-display': 'swap' } },
        { path, readFrom: css },
      ),
    ).toThrow(expect.objectContaining({ code: 'not-found' }));

    const [base, kana] = familyOf(css, 'A').faces;
    expect(isEditableFace(base)).toBe(true);
    expect(() =>
      swapProjectFontFaces(`/* moved */\n${css}`, base, kana, {
        path,
        readFrom: css,
      }),
    ).toThrow(expect.objectContaining({ code: 'not-found' }));
  });
});

describe("copies of a provider's family", () => {
  const url = provider.buildStylesheetUrl({
    families: [{ family: 'Noto Sans JP', axes: ['wght'], tuples: [[400]] }],
    display: 'swap',
  });
  const own = {
    family: 'Mix',
    src: [{ kind: 'url', url: 'fonts/latin.woff2' }],
    descriptors: { 'font-weight': '400' },
  } as const;
  const faces = copyFontFaces(notoSansJp, {
    baseUrl: url,
    family: 'Mix',
    descriptors: { 'font-weight': '400' },
    selection: ['kana', 'kanji'],
  });
  const css = addFontCopy(addFontFace('', own), {
    url,
    selection: ['kana', 'kanji'],
    faces,
  });

  it('reads a copy as one face, which covers what its rules do together', () => {
    const [mix] = read(css).fonts;
    expect(mix.faces).toHaveLength(2);
    const copy = mix.faces[1];
    expect(copy.source).toEqual({
      kind: 'provider-copy',
      providerId: 'example',
      url,
      family: 'Noto Sans JP',
      selection: ['kana', 'kanji'],
    });
    expect(copy.rule.kind).toBe('copy');
    expect(copy.descriptors['font-weight']).toBe('400');
    expect(copy.descriptors['font-display']).toBe('swap');
    const covered = parseUnicodeRange(copy.descriptors['unicode-range']) ?? [];
    expect(intersectRanges(covered, [[0x3042, 0x3042]])).toEqual([
      [0x3042, 0x3042],
    ]);
    expect(intersectRanges(covered, [[0x41, 0x41]])).toEqual([]);
    expect([
      isRemovableFace(copy),
      isMovableFace(copy),
      isEditableFace(copy),
    ]).toEqual([true, true, false]);
  });

  it('removes and moves a copy whole', () => {
    const [ownFace, copy] = read(css).fonts[0].faces;
    const removed = removeProjectFont(
      css,
      { kind: 'faces', faces: [copy] },
      { path, readFrom: css, providers },
    );
    expect(removed).toBe(addFontFace('', own));
    const swapped = swapProjectFontFaces(css, ownFace, copy, {
      path,
      readFrom: css,
    });
    const moved = read(swapped).fonts[0].faces;
    expect(moved.map((it) => it.rule.kind)).toEqual(['copy', 'font-face']);
    expect(moved[0].descriptors).toEqual(copy.descriptors);
  });

  it('reads the rules one by one once one is edited to another weight', () => {
    const at = css.lastIndexOf('font-weight: 400');
    const edited = `${css.slice(0, at)}font-weight: 700${css.slice(at + 'font-weight: 400'.length)}`;
    const [mix] = read(edited).fonts;
    expect(mix.faces).toHaveLength(1 + faces.length);
    expect(mix.faces.every((it) => it.rule.kind === 'font-face')).toBe(true);
  });

  it('reads the rules one by one once the copy is not of a known provider', () => {
    const unknown = css.replaceAll(url, 'https://elsewhere.test/css2?family=X');
    const [mix] = read(unknown).fonts;
    expect(mix.faces).toHaveLength(1 + faces.length);
    expect(mix.faces.every((it) => it.rule.kind === 'font-face')).toBe(true);
    expect(mix.faces.every(isMovableFace)).toBe(true);
    const [, first, second] = mix.faces;
    const swapped = swapProjectFontFaces(unknown, first, second, {
      path,
      readFrom: unknown,
    });
    expect(read(swapped).fonts[0].faces[1].descriptors).toEqual(
      second.descriptors,
    );
  });
});
