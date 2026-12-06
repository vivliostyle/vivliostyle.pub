import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

import {
  composeHostFontRules,
  createStylesheetLoader,
  extractHostFontRules,
  type HostFontOptions,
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
      rules.unresolved.map(({ kind, url, reason }) => [kind, url, reason]),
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

describe('readExternalFontCss', () => {
  it('resolves URLs against the stylesheet', () => {
    const css = `@import "nested.css";
@font-face { font-family: X; src: url(files/x.woff2) format("woff2"), local(X); font-weight: 700; }
.ignored { color: red; }`;
    expect(readExternalFontCss(css, 'https://kit.test/a/k.css')).toEqual({
      imports: ['https://kit.test/a/nested.css'],
      faces: [
        '@font-face{font-family:"X";src:url("https://kit.test/a/files/x.woff2") format("woff2"), local("X");font-weight:700}',
      ],
    });
  });

  it('reads every face of a provider stylesheet', () => {
    const { faces } = readExternalFontCss(
      notoSansJp,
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
    const { rules, failures } = await composeHostFontRules(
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
        url: 'https://a.test/missing.css',
        message: 'Failed to fetch https://a.test/missing.css',
      },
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
