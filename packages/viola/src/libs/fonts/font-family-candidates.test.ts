import { describe, expect, it } from 'vitest';

import {
  collectFontFamilyCandidates,
  type FontFamilyCandidateSources,
} from './font-family-candidates';
import { readProjectFonts } from './project-fonts';
import { defineCss2Provider } from './provider';
import { collectUsedFontFamilies } from './used-families';

const provider = defineCss2Provider({
  id: 'example',
  name: 'Example Fonts',
  stylesheetUrl: 'https://fonts.example.test/css2',
  fontOrigins: ['https://files.example.test'],
  features: { variableAxes: true, textSubset: true, unicodeRangeSubsets: true },
});
const providers = [provider];
const css2Url = (family: string) =>
  provider.buildStylesheetUrl({
    families: [{ family, axes: [], tuples: [] }],
  });

const fontsOf = (path: string, css: string) =>
  readProjectFonts([{ path, css }], { providers, entryContext: '' }).fonts;

const summarize = (sources: FontFamilyCandidateSources<'example'>) =>
  Object.fromEntries(
    collectFontFamilyCandidates(sources).map(({ id, candidates }) => [
      id,
      candidates.map(
        ({ entry, loaded, installed }) =>
          `${entry.kind}:${entry.name}${loaded ? '' : ' (not loaded)'}${installed ? ' (installed)' : ''}`,
      ),
    ]),
  );

const projectCss = `@import url("${css2Url('Noto Sans JP')}");
@font-face { font-family: "My Font"; src: url("fonts/my.woff2"); }
@font-face { font-family: 'my font'; src: url("fonts/my-bold.woff2"); font-weight: 700; }
`;

const themeCss = `@import url("${css2Url('Roboto')}");
@font-face { font-family: "Theme Serif"; src: url("./fonts/serif.woff2"); }
@font-face { font-family: "Theme Web"; src: url("https://example.test/web.woff2"); }
@font-face { font-family: "Noto Sans JP"; src: url("./fonts/noto.woff2"); }
`;

describe('collectFontFamilyCandidates', () => {
  it('groups the families of the project and of the theme', () => {
    expect(
      summarize({
        projectFonts: fontsOf('fonts.css', projectCss),
        themeFonts: fontsOf('', themeCss),
      }),
    ).toMatchInlineSnapshot(`
      {
        "installed": [],
        "project": [
          "family:Noto Sans JP",
          "family:My Font",
        ],
        "theme": [
          "family:Roboto",
          "family:Theme Serif",
          "family:Theme Web",
        ],
      }
    `);
  });

  it('drops a family the theme defines once the project does, whatever its case', () => {
    const { theme } = summarize({
      projectFonts: fontsOf(
        'style.css',
        `@font-face { font-family: theme serif; src: url(a.woff2); }`,
      ),
      themeFonts: fontsOf('', themeCss),
    });
    expect(theme).toEqual([
      'family:Roboto',
      'family:Theme Web',
      'family:Noto Sans JP',
    ]);
  });

  it('tells which families the app has no face of', () => {
    const themeFonts = fontsOf('', themeCss);
    const start = (family: string) => {
      const face = themeFonts.find((it) => it.family === family)?.faces[0];
      return face?.rule.start ?? -1;
    };
    const projectFonts = fontsOf('fonts.css', projectCss);
    const [notoSansJp, myFont] = projectFonts;
    const { project, theme } = summarize({
      projectFonts,
      themeFonts,
      unloadedRules: [
        {
          sheet: { kind: 'package', packageName: 'theme' },
          start: start('Theme Serif'),
        },
        {
          sheet: { kind: 'project', path: 'fonts.css' },
          start: myFont.faces[0].rule.start,
        },
      ],
      failedStylesheets: [
        notoSansJp.faces[0].source.kind === 'provider'
          ? notoSansJp.faces[0].source.url
          : '',
      ],
    });
    expect(project).toEqual([
      'family:Noto Sans JP (not loaded)',
      // Its bold face was taken on
      'family:My Font',
    ]);
    expect(theme).toEqual([
      'family:Roboto',
      'family:Theme Serif (not loaded)',
      'family:Theme Web',
    ]);
  });

  it('does not take a rule of the theme for one of a project stylesheet at the same offset', () => {
    const projectFonts = fontsOf(
      'style.css',
      `@font-face { font-family: A; src: url(a.woff2); }`,
    );
    const themeFonts = fontsOf(
      '',
      `@font-face { font-family: B; src: url(b.woff2); }`,
    );
    const { project, theme } = summarize({
      projectFonts,
      themeFonts,
      unloadedRules: [
        { sheet: { kind: 'package', packageName: 'theme' }, start: 0 },
      ],
    });
    expect(project).toEqual(['family:A']);
    expect(theme).toEqual(['family:B (not loaded)']);
  });

  it('tells families that only fonts installed on the device back', () => {
    const { project } = summarize({
      projectFonts: fontsOf(
        'fonts.css',
        `@font-face { font-family: Installed; src: local("Installed W3"); font-weight: 300; }
@font-face { font-family: Installed; src: local("Installed W6"); font-weight: 600; }
@font-face { font-family: Mixed; src: local("Mixed W3"); }
@font-face { font-family: Mixed; src: url(mixed-bold.woff2); font-weight: 700; }
@font-face { font-family: Copied; src: local("Copied"), url(copied.woff2); }
`,
      ),
      themeFonts: [],
    });
    expect(project).toEqual([
      'family:Installed (installed)',
      'family:Mixed',
      'family:Copied',
    ]);
  });

  it('offers the families the project names but nothing defines as installed', () => {
    const custom = `:root { --vs-font-family: "Hiragino Mincho ProN", "my font", serif; }
h1 { font-family: Roboto, "Gen Shin Gothic P", sans-serif; }`;
    const { installed } = summarize({
      projectFonts: fontsOf('fonts.css', projectCss),
      themeFonts: fontsOf('', themeCss),
      usedFamilies: collectUsedFontFamilies([
        { path: 'custom.css', css: custom },
      ]),
    });
    expect(installed).toEqual([
      'family:Hiragino Mincho ProN (installed)',
      'family:Gen Shin Gothic P (installed)',
    ]);
  });
});
