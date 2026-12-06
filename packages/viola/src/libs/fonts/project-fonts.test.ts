import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { readProjectFonts } from './project-fonts';
import { defineCss2Provider } from './provider';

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
      fetchedStylesheets: new Map([[url, notoSansJp]]),
    });
    expect(fonts).toHaveLength(1);
    expect(fonts[0].family).toBe('Noto Sans JP');
    expect(fonts[0].faces).toHaveLength(124);
    expect(fonts[0].faces[0]).toMatchObject({
      source: { kind: 'external', url },
      rule: { path: 'fonts.css', kind: 'import', start: 0 },
      descriptors: { 'font-weight': '400', 'font-display': 'swap' },
    });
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
