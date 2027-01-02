import { describe, expect, it } from 'vitest';

import { readExternalStylesheetFonts } from './external-stylesheets';
import { defineCss2Provider } from './provider';

const provider = defineCss2Provider({
  id: 'example',
  name: 'Example Fonts',
  stylesheetUrl: 'https://fonts.example.test/css2',
  fontOrigins: ['https://files.example.test'],
  features: { variableAxes: true, textSubset: true, unicodeRangeSubsets: true },
});
const providers = [provider];

const providerUrl = provider.buildStylesheetUrl({
  families: [
    { family: 'Noto Sans JP', axes: ['wght'], tuples: [[400], [700]] },
    { family: 'Pacifico', axes: [], tuples: [] },
  ],
  display: 'swap',
});
const kitUrl = 'https://kit.example.test/abc.css';

const list = (
  stylesheets: { path: string; css: string }[],
  available: ReadonlyMap<string, string> = new Map(),
) => {
  const loaded: string[] = [];
  const result = readExternalStylesheetFonts(stylesheets, {
    providers,
    entryContext: 'drafts',
    loadStylesheet: async (url) => {
      loaded.push(url);
      const css = available.get(url);
      if (css === undefined) {
        throw new Error('404');
      }
      return css;
    },
  });
  return { result, loaded };
};

describe('readExternalStylesheetFonts', () => {
  it("lists a provider's stylesheet with the families of its URL, without fetching it", async () => {
    const { result, loaded } = list([
      { path: 'fonts.css', css: `@import url("${providerUrl}");` },
    ]);
    expect(await result).toEqual([
      {
        url: providerUrl,
        providerId: 'example',
        families: ['Noto Sans JP', 'Pacifico'],
      },
    ]);
    expect(loaded).toEqual([]);
  });

  it('lists the families of any other stylesheet from its content', async () => {
    const css = `@import "${kitUrl}";`;
    const available = new Map([
      [
        kitUrl,
        `@font-face { font-family: "Kit Serif"; src: url(a.woff2); }
         @font-face { font-family: "Kit Serif"; font-weight: 700; src: url(b.woff2); }
         @font-face { font-family: "Kit Sans"; src: url(c.woff2); }`,
      ],
    ]);
    expect(await list([{ path: 'fonts.css', css }], available).result).toEqual([
      { url: kitUrl, families: ['Kit Serif', 'Kit Sans'] },
    ]);
  });

  it('lists the families of the stylesheets it imports as its own', async () => {
    const available = new Map([
      [
        kitUrl,
        '@import "nested.css"; @font-face { font-family: Kit; src: url(a.woff2); }',
      ],
      [
        'https://kit.example.test/nested.css',
        '@font-face { font-family: Nested; src: url(b.woff2); }',
      ],
    ]);
    expect(
      await list(
        [{ path: 'fonts.css', css: `@import "${kitUrl}";` }],
        available,
      ).result,
    ).toEqual([{ url: kitUrl, families: ['Nested', 'Kit'] }]);
  });

  it('lists a stylesheet that could not be fetched without families', async () => {
    expect(
      await list([{ path: 'fonts.css', css: `@import "${kitUrl}";` }]).result,
    ).toEqual([{ url: kitUrl, families: [] }]);
  });

  it('lists and fetches a stylesheet once however many stylesheets import it', async () => {
    const { result, loaded } = list([
      {
        path: 'fonts.css',
        css: `@import url("${providerUrl}");\n@import "${kitUrl}";`,
      },
      {
        path: 'style.css',
        css: `@import url("${providerUrl}");\n@import "${kitUrl}";`,
      },
    ]);
    expect(await result).toEqual([
      {
        url: providerUrl,
        providerId: 'example',
        families: ['Noto Sans JP', 'Pacifico'],
      },
      { url: kitUrl, families: [] },
    ]);
    expect(loaded).toEqual([kitUrl]);
  });

  it('leaves out an import the browser ignores', async () => {
    const { result, loaded } = list([
      {
        path: 'style.css',
        css: `body { color: red; }\n@import url("${providerUrl}");\n@import "${kitUrl}";`,
      },
    ]);
    expect(await result).toEqual([]);
    expect(loaded).toEqual([]);
  });

  it('leaves out fonts that no external stylesheet brings in', async () => {
    expect(
      await list([
        {
          path: 'fonts.css',
          css: `@import "data:text/css,@font-face{font-family:Inline;src:url(x.woff2)}";
@font-face { font-family: "Asset"; src: url("assets/fonts/a.woff2"); }
@font-face { font-family: "Remote"; src: url("https://files.example.test/r.woff2"); }
@font-face { font-family: "Device"; src: local("Hiragino Mincho ProN"); }`,
        },
      ]).result,
    ).toEqual([]);
  });
});
