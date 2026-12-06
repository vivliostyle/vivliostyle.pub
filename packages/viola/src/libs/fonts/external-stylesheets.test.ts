import { describe, expect, it } from 'vitest';

import { listExternalStylesheetFonts } from './external-stylesheets';
import { readProjectFonts } from './project-fonts';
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
  fetchedStylesheets?: ReadonlyMap<string, string>,
) =>
  listExternalStylesheetFonts(
    readProjectFonts(stylesheets, {
      providers,
      entryContext: 'drafts',
      fetchedStylesheets,
    }),
  );

describe('listExternalStylesheetFonts', () => {
  it("lists a provider's stylesheet with the families of its URL", () => {
    expect(
      list([{ path: 'fonts.css', css: `@import url("${providerUrl}");` }]),
    ).toEqual([
      {
        url: providerUrl,
        providerId: 'example',
        families: ['Noto Sans JP', 'Pacifico'],
      },
    ]);
  });

  it('lists the families of any other stylesheet when its content was fetched', () => {
    const css = `@import "${kitUrl}";`;
    const fetched = new Map([
      [
        kitUrl,
        `@font-face { font-family: "Kit Serif"; src: url(a.woff2); }
         @font-face { font-family: "Kit Serif"; font-weight: 700; src: url(b.woff2); }
         @font-face { font-family: "Kit Sans"; src: url(c.woff2); }`,
      ],
    ]);
    expect(list([{ path: 'fonts.css', css }], fetched)).toEqual([
      { url: kitUrl, families: ['Kit Serif', 'Kit Sans'] },
    ]);
    expect(list([{ path: 'fonts.css', css }])).toEqual([
      { url: kitUrl, families: [] },
    ]);
  });

  it('lists a stylesheet once however many stylesheets import it', () => {
    expect(
      list([
        { path: 'fonts.css', css: `@import url("${providerUrl}");` },
        { path: 'style.css', css: `@import url("${providerUrl}");` },
      ]),
    ).toEqual([
      {
        url: providerUrl,
        providerId: 'example',
        families: ['Noto Sans JP', 'Pacifico'],
      },
    ]);
  });

  it('leaves out an import the browser ignores', () => {
    expect(
      list([
        {
          path: 'style.css',
          css: `body { color: red; }\n@import url("${providerUrl}");`,
        },
      ]),
    ).toEqual([]);
  });

  it('leaves out fonts that no external stylesheet brings in', () => {
    expect(
      list([
        {
          path: 'fonts.css',
          css: `@import "data:text/css,@font-face{font-family:Inline;src:url(x.woff2)}";
@font-face { font-family: "Asset"; src: url("assets/fonts/a.woff2"); }
@font-face { font-family: "Remote"; src: url("https://files.example.test/r.woff2"); }
@font-face { font-family: "Device"; src: local("Hiragino Mincho ProN"); }`,
        },
      ]),
    ).toEqual([]);
  });
});
