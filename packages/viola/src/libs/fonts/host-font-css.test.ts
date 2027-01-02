import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

import { CssScanner } from '../css/scanner';
import { scanFontCss } from './font-css';
import {
  composeHostFontRules,
  createStylesheetLoader,
  extractHostFontRules,
  type HostFontOptions,
  parseFontFamilyList,
  readExternalFontCss,
  syncRules,
} from './host-font-css';

const notoSansJp = readFileSync(
  new URL('./testdata/noto-sans-jp-400.css', import.meta.url),
  'utf8',
);

const options: HostFontOptions = {
  entryContext: 'drafts',
  assetUrl: ({ urlPath }) => `/served/${urlPath}`,
};

const isSingleFontFace = (rule = '') => {
  const rules = new CssScanner(rule).scanStylesheet();
  return (
    rules.length === 1 &&
    rules[0].atName === 'font-face' &&
    rules[0].end === rule.length
  );
};

// Each value would end its rule were it written into `tech()` as read
const UNSAFE_TECHS = [
  '"x)} body{outline:5px solid red} @font-face{font-family:Y;src:url(b"',
  "'variations)} .a{color:red} @font-face{font-family:Z;src:url(c'",
  '"variations); color: red"',
];

const faceCss = (rules: { parts: { kind: string; css?: string }[] }) =>
  rules.parts.flatMap((it) => (it.kind === 'font-face' ? [it.css] : []));

describe('extractHostFontRules', () => {
  it('points relative URLs to where the app serves the files', () => {
    const css = `
@font-face {
  font-family: Asset;
  src: local("Asset Regular"), url("assets/fonts/a.woff2?v=2#x") format("woff2");
  font-weight: 100 900;
  unicode-range: U+3000-30FF;
}
@font-face { font-family: Nested; src: url(b.otf); }
`;
    const nested =
      '@font-face { font-family: Nested; src: url(../assets/b.otf); }';
    const rules = extractHostFontRules(
      [
        { kind: 'project', path: 'fonts.css', css },
        { kind: 'project', path: 'styles/more.css', css: nested },
      ],
      options,
    );
    expect(faceCss(rules)).toEqual([
      '@font-face{font-family:"Asset";src:local("Asset Regular"), url("/served/assets/fonts/a.woff2") format("woff2");font-weight:100 900;unicode-range:U+3000-30FF}',
      '@font-face{font-family:"Nested";src:url("/served/b.otf")}',
      '@font-face{font-family:"Nested";src:url("/served/assets/b.otf")}',
    ]);
    expect(rules.assets).toEqual([
      'drafts/assets/fonts/a.woff2',
      'drafts/b.otf',
      'drafts/assets/b.otf',
    ]);
    expect(rules.unresolved).toEqual([]);
  });

  it('keeps absolute URLs, data URLs and device fonts as they are', () => {
    const css = `
@font-face { font-family: "Remote Font"; src: url(https://cdn.test/r.woff2?x=1#y), url(//cdn.test/r.woff); }
@font-face { font-family: Data; src: url("data:font/woff2;base64,d09GMgAB") format("woff2"); }
@font-face { font-family: Device; src: local(Device), local("Device Bold"); font-weight: bold; }
`;
    const rules = extractHostFontRules(
      [{ kind: 'project', path: 'style.css', css }],
      options,
    );
    expect(faceCss(rules)).toEqual([
      '@font-face{font-family:"Remote Font";src:url("https://cdn.test/r.woff2?x=1#y"), url("//cdn.test/r.woff")}',
      '@font-face{font-family:"Data";src:url("data:font/woff2;base64,d09GMgAB") format("woff2")}',
      '@font-face{font-family:"Device";src:local("Device"), local("Device Bold");font-weight:bold}',
    ]);
    expect(rules.assets).toEqual([]);
  });

  it('lists the URLs that name no file the app serves', () => {
    const css = `@font-face { font-family: A; src: url(../a.woff2), url(/b.woff2); }
@font-face { font-family: B; src: url(../a.woff2), url(b.woff2); }`;
    const rules = extractHostFontRules(
      [{ kind: 'project', path: 'fonts.css', css }],
      options,
    );
    expect(faceCss(rules)).toEqual([
      '@font-face{font-family:"B";src:url("/served/b.woff2")}',
    ]);
    const end = css.indexOf('}') + 1;
    expect(rules.unresolved).toEqual([
      {
        sheet: { kind: 'project', path: 'fonts.css' },
        kind: 'font-face',
        start: 0,
        end,
        url: '../a.woff2',
        reason: 'outside',
      },
      {
        sheet: { kind: 'project', path: 'fonts.css' },
        kind: 'font-face',
        start: 0,
        end,
        url: '/b.woff2',
        reason: 'root-relative',
      },
      {
        sheet: { kind: 'project', path: 'fonts.css' },
        kind: 'font-face',
        start: end + 1,
        end: css.length,
        url: '../a.woff2',
        reason: 'outside',
      },
    ]);
  });

  it('takes external imports in cascade order, and lists local ones', () => {
    const provider = 'https://fonts.example.test/css2?family=Noto+Sans+JP';
    const fontsCss = `@import url("${provider}");\n@import "local.css";\n@font-face { font-family: A; src: url(a.woff2); }\n`;
    const styleCss = `@import url(https://kit.test/k.css);\n.a { color: red; }\n@import url("https://late.test/l.css");\n`;
    const rules = extractHostFontRules(
      [
        { kind: 'project', path: 'fonts.css', css: fontsCss },
        { kind: 'project', path: 'style.css', css: styleCss },
      ],
      options,
    );
    expect(rules.parts).toEqual([
      { kind: 'stylesheet', url: provider },
      {
        kind: 'font-face',
        css: '@font-face{font-family:"A";src:url("/served/a.woff2")}',
      },
      { kind: 'stylesheet', url: 'https://kit.test/k.css' },
    ]);
    expect(rules.unresolved).toEqual([
      {
        sheet: { kind: 'project', path: 'fonts.css' },
        kind: 'import',
        start: fontsCss.indexOf('@import "local'),
        end: fontsCss.indexOf('\n@font-face'),
        url: 'local.css',
        reason: 'local-import',
      },
    ]);
  });

  it('takes only what reaches the web from a theme package', () => {
    const css = `@import url("https://fonts.example.test/css2?family=A");
@import "./parts.css";
@font-face { font-family: Packaged; src: url(fonts/p.woff2), url(https://cdn.test/p.woff2); }
@font-face { font-family: Bundled; src: url(../fonts/b.woff2); }`;
    const rules = extractHostFontRules(
      [{ kind: 'package', packageName: '@vivliostyle/theme-x', css }],
      options,
    );
    expect(rules.parts).toEqual([
      { kind: 'stylesheet', url: 'https://fonts.example.test/css2?family=A' },
      {
        kind: 'font-face',
        css: '@font-face{font-family:"Packaged";src:url("https://cdn.test/p.woff2")}',
      },
    ]);
    expect(
      rules.unresolved.map((it) => [it.kind, 'url' in it && it.url, it.reason]),
    ).toEqual([
      ['import', './parts.css', 'package-file'],
      ['font-face', 'fonts/p.woff2', 'package-file'],
      ['font-face', '../fonts/b.woff2', 'package-file'],
    ]);
    expect(rules.unresolved[0].sheet).toEqual({
      kind: 'package',
      packageName: '@vivliostyle/theme-x',
    });
  });

  it('leaves out what does not belong in an @font-face rule', () => {
    const css = `@font-face {
  font-family: "A \\"quoted\\" name";
  src: url(a.woff2);
  font-display: swap !important;
  --custom: 1;
  font-style: italic;
  font-style: oblique 10deg;
}
@font-face { src: url(no-family.woff2); }
@font-face { font-family: "No source"; }
.a { font-family: A; }`;
    const rules = extractHostFontRules(
      [{ kind: 'project', path: 'style.css', css }],
      options,
    );
    expect(faceCss(rules)).toEqual([
      '@font-face{font-family:"A \\"quoted\\" name";src:url("/served/a.woff2");font-style:oblique 10deg}',
    ]);
  });
});

describe('extractHostFontRules, for what reaches the app', () => {
  it('fetches stylesheets only over HTTPS or from data URLs', () => {
    const urls = [
      'https://kit.test/a.css',
      '//kit.test/b.css',
      'data:text/css,@font-face{font-family:D;src:url(https://cdn.test/d.woff2)}',
      'http://kit.test/c.css',
      'ftp://kit.test/e.css',
      'file:///etc/f.css',
    ];
    const css = urls.map((url) => `@import url("${url}");`).join('\n');
    const rules = extractHostFontRules(
      [{ kind: 'project', path: 'fonts.css', css }],
      options,
    );
    expect(rules.parts).toEqual(
      urls.slice(0, 3).map((url) => ({ kind: 'stylesheet', url })),
    );
    expect(
      rules.unresolved.map((it) => [it.reason, 'url' in it && it.url]),
    ).toEqual(urls.slice(3).map((url) => ['unsupported-scheme', url]));
  });

  it('leaves out faces of the families the app uses', () => {
    const css = `@font-face { font-family: Menlo; src: url(m.woff2); }
@font-face { font-family: "noto color emoji"; src: local(Emoji); }
@font-face { font-family: "Menlo Pro"; src: url(p.woff2); }
@font-face { font-family: " Noto  Color\\9 Emoji "; src: local(Emoji); }`;
    const rules = extractHostFontRules(
      [{ kind: 'project', path: 'fonts.css', css }],
      { ...options, reservedFamilies: ['Menlo', 'Noto Color Emoji'] },
    );
    expect(faceCss(rules)).toEqual([
      '@font-face{font-family:"Menlo Pro";src:url("/served/p.woff2")}',
    ]);
    expect(rules.assets).toEqual(['drafts/p.woff2']);
    expect(rules.unresolved).toEqual([
      {
        sheet: { kind: 'project', path: 'fonts.css' },
        kind: 'font-face',
        start: 0,
        end: css.indexOf('}') + 1,
        reason: 'reserved-family',
        family: 'Menlo',
      },
      {
        sheet: { kind: 'project', path: 'fonts.css' },
        kind: 'font-face',
        start: css.indexOf('}') + 2,
        end: css.indexOf('}', css.indexOf('}') + 1) + 1,
        reason: 'reserved-family',
        family: 'noto color emoji',
      },
      {
        sheet: { kind: 'project', path: 'fonts.css' },
        kind: 'font-face',
        start: css.lastIndexOf('@font-face'),
        end: css.length,
        reason: 'reserved-family',
        family: ' Noto  Color\tEmoji ',
      },
    ]);
  });
});

describe('extractHostFontRules, for what reaches the app, from the values of src', () => {
  it.each(UNSAFE_TECHS)('writes only @font-face rules for tech(%s)', (tech) => {
    const css = `@font-face { font-family: X; src: url("a.woff2") tech(${tech}), url(b.woff2) tech(variations); }
@font-face { font-family: Y; src: url("c.woff2") tech(${tech}); }`;
    const rules = faceCss(
      extractHostFontRules(
        [{ kind: 'project', path: 'fonts.css', css }],
        options,
      ),
    );
    expect(rules).toEqual([
      '@font-face{font-family:"X";src:url("/served/b.woff2") tech(variations)}',
    ]);
    expect(rules.every(isSingleFontFace)).toBe(true);
  });

  it('keeps values of format(), local() and url() in strings', () => {
    const value = 'x)} body{color:red} @font-face{font-family:Y;src:url(b';
    const css = `@font-face { font-family: X; src: local(${JSON.stringify(value)}), url(${JSON.stringify(`https://a.test/${value}`)}) format(${JSON.stringify(value)}); }`;
    const rules = faceCss(
      extractHostFontRules(
        [{ kind: 'project', path: 'fonts.css', css }],
        options,
      ),
    );
    expect(rules).toHaveLength(1);
    expect(rules.every(isSingleFontFace)).toBe(true);
  });
});

describe('parseFontFamilyList', () => {
  it('reads the families of a font stack', () => {
    expect(
      parseFontFamilyList(
        `ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New',\n    monospace`,
      ),
    ).toEqual([
      'ui-monospace',
      'SFMono-Regular',
      'Menlo',
      'Monaco',
      'Consolas',
      'Liberation Mono',
      'Courier New',
      'monospace',
    ]);
    expect(
      parseFontFamilyList(' "Apple Color Emoji" , "A \\" B", sans-serif'),
    ).toEqual(['Apple Color Emoji', 'A " B', 'sans-serif']);
    expect(parseFontFamilyList('')).toEqual([]);
  });
});

describe('readExternalFontCss', () => {
  it('resolves URLs against the stylesheet', () => {
    const css = `@font-face { font-family: X; src: url(files/x.woff2) format("woff2"), local(X); font-weight: 700; }
.ignored { color: red; }`;
    expect(
      readExternalFontCss(scanFontCss(css), 'https://kit.test/a/k.css'),
    ).toEqual({
      reserved: [],
      faces: [
        '@font-face{font-family:"X";src:url("https://kit.test/a/files/x.woff2") format("woff2"), local("X");font-weight:700}',
      ],
    });
  });

  it('reads every face of a provider stylesheet', () => {
    const { faces } = readExternalFontCss(
      scanFontCss(notoSansJp),
      'https://fonts.example.test/css2?family=Noto+Sans+JP',
    );
    expect(faces).toHaveLength(124);
    expect(faces[0]).toMatch(
      /^@font-face\{font-family:"Noto Sans JP";src:url\("https:\/\/fonts\.gstatic\.com\/.+\.woff2"\) format\("woff2"\);font-style:normal;font-weight:400;font-display:swap;unicode-range:U\+25ee8, /,
    );
  });
});

describe('composeHostFontRules', () => {
  it('puts the faces of each stylesheet where it is imported', async () => {
    const sheets: Record<string, string> = {
      'https://a.test/a.css': `@import "b.css";\n@font-face { font-family: A; src: url(a.woff2); }`,
      'https://a.test/b.css': `@import "a.css";\n@font-face { font-family: B; src: url(b.woff2); } body { color: red }`,
    };
    const load = vi.fn(async (url: string) => {
      const css = sheets[url];
      if (css === undefined) {
        throw new Error(`Failed to fetch ${url}`);
      }
      return css;
    });
    const { rules, fetched, failures } = await composeHostFontRules(
      [
        { kind: 'font-face', css: 'first' },
        { kind: 'stylesheet', url: 'https://a.test/a.css' },
        { kind: 'stylesheet', url: 'https://a.test/missing.css' },
        { kind: 'font-face', css: 'last' },
      ],
      load,
    );
    expect(rules).toEqual([
      'first',
      '@font-face{font-family:"B";src:url("https://a.test/b.woff2")}',
      '@font-face{font-family:"A";src:url("https://a.test/a.woff2")}',
      'last',
    ]);
    expect(failures).toEqual([
      {
        root: 'https://a.test/missing.css',
        url: 'https://a.test/missing.css',
        kind: 'fetch',
        message: 'Failed to fetch https://a.test/missing.css',
      },
    ]);
    expect(fetched).toEqual({
      'https://a.test/a.css': [
        sheets['https://a.test/b.css'],
        sheets['https://a.test/a.css'],
      ],
    });
  });

  it('resolves URLs in a protocol-relative stylesheet', async () => {
    const load = vi.fn(
      async (_url: string) =>
        `@import "b.css";\n@font-face { font-family: A; src: url(a.woff2); }`,
    );
    const { rules } = await composeHostFontRules(
      [{ kind: 'stylesheet', url: '//a.test/a.css' }],
      load,
    );
    expect(load.mock.calls.map(([url]) => url)).toEqual([
      '//a.test/a.css',
      'https://a.test/b.css',
    ]);
    expect(rules).toContain(
      '@font-face{font-family:"A";src:url("https://a.test/a.woff2")}',
    );
  });
});

describe('composeHostFontRules, for what reaches the app', () => {
  it('fetches no import over another scheme, and leaves out reserved families', async () => {
    const load = vi.fn(
      async () => `@import "http://plain.test/p.css";
@font-face { font-family: Menlo; src: url(m.woff2); }
@font-face { font-family: Kit; src: url(k.woff2); }`,
    );
    const result = await composeHostFontRules(
      [{ kind: 'stylesheet', url: 'https://kit.test/k.css' }],
      load,
      { reservedFamilies: ['menlo'] },
    );
    expect(result).toMatchObject({
      rules: [
        '@font-face{font-family:"Kit";src:url("https://kit.test/k.woff2")}',
      ],
      failures: [
        {
          root: 'https://kit.test/k.css',
          url: 'http://plain.test/p.css',
          kind: 'unsupported-scheme',
        },
      ],
      reserved: [{ url: 'https://kit.test/k.css', family: 'Menlo' }],
    });
    expect(load).toHaveBeenCalledTimes(1);
  });
});

describe('composeHostFontRules, for what reaches the app, from the values of src', () => {
  it('writes only @font-face rules for the faces of an external stylesheet', async () => {
    const load = vi.fn(async (url: string) =>
      url.endsWith('a.css')
        ? `@import "b.css";\n${UNSAFE_TECHS.map((tech) => `@font-face { font-family: A; src: url(a.woff2) tech(${tech}); }`).join('\n')}`
        : '@font-face { font-family: B; src: url(b.woff2) tech(color-COLRv1, variations), url(b.woff); }',
    );
    const { rules } = await composeHostFontRules(
      [{ kind: 'stylesheet', url: 'https://a.test/a.css' }],
      load,
    );
    expect(rules).toEqual([
      '@font-face{font-family:"B";src:url("https://a.test/b.woff2") tech(color-COLRv1, variations), url("https://a.test/b.woff")}',
    ]);
  });
});

describe('createStylesheetLoader', () => {
  it('fetches once, and tries a failure again after a while', async () => {
    vi.useFakeTimers();
    try {
      let fail = true;
      const fetchText = vi.fn(async () => {
        if (fail) {
          throw new Error('offline');
        }
        return 'css';
      });
      const load = createStylesheetLoader({ fetchText, failureTtlMs: 1000 });
      await expect(load('u')).rejects.toThrow('offline');
      await expect(load('u')).rejects.toThrow('offline');
      expect(fetchText).toHaveBeenCalledTimes(1);

      fail = false;
      await vi.advanceTimersByTimeAsync(1000);
      await expect(load('u')).resolves.toBe('css');
      await expect(load('u')).resolves.toBe('css');
      expect(fetchText).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('syncRules', () => {
  const sheetOf = (rules: string[]) => ({
    rules: [...rules],
    insertRule: vi.fn(function (
      this: { rules: string[] },
      rule: string,
      index = 0,
    ) {
      if (rule.startsWith('bad')) {
        throw new SyntaxError(rule);
      }
      this.rules.splice(index, 0, rule);
      return index;
    }),
    deleteRule: vi.fn(function (this: { rules: string[] }, index: number) {
      this.rules.splice(index, 1);
    }),
  });

  it('replaces only the rules between those that stay', () => {
    const current = ['a', 'b', 'c', 'd'];
    const sheet = sheetOf(current);
    const next = syncRules(sheet, current, ['a', 'x', 'y', 'd']);
    expect(sheet.rules).toEqual(['a', 'x', 'y', 'd']);
    expect(next).toEqual(['a', 'x', 'y', 'd']);
    expect(sheet.deleteRule).toHaveBeenCalledTimes(2);
    expect(sheet.insertRule).toHaveBeenCalledTimes(2);
  });

  it('handles additions, removals and repeated rules', () => {
    for (const [from, to] of [
      [[], ['a', 'b']],
      [['a', 'b'], []],
      [
        ['a', 'a'],
        ['a', 'a', 'a'],
      ],
      [['a', 'b', 'a'], ['a']],
      [
        ['a', 'b'],
        ['b', 'a'],
      ],
    ]) {
      const sheet = sheetOf(from);
      syncRules(sheet, from, to);
      expect(sheet.rules).toEqual(to);
    }
  });

  it('keeps the indices when the sheet refuses a rule', () => {
    const sheet = sheetOf([]);
    const current = syncRules(sheet, [], ['a', 'bad', 'c']);
    expect(sheet.rules).toEqual(['a', '@media not all{}', 'c']);
    syncRules(sheet, current, ['a', 'c']);
    expect(sheet.rules).toEqual(['a', 'c']);
  });
});
