import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import {
  addFontCopy,
  addFontFace,
  addStylesheetImport,
  FontCssEditError,
  removeFontCopy,
  removeFontFace,
  removeStylesheetImport,
  scanFontCss,
  setStylesheetImportUrl,
  swapFontFaces,
  updateFontFace,
} from './font-css';

// What fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400&display=swap
// serves to a current Chrome
const notoSansJp = readFileSync(
  new URL('./testdata/noto-sans-jp-400.css', import.meta.url),
  'utf8',
);

const expectEditError = (edit: () => unknown, code: string) => {
  try {
    edit();
  } catch (error) {
    expect(error).toBeInstanceOf(FontCssEditError);
    expect((error as FontCssEditError).code).toBe(code);
    return;
  }
  expect.unreachable('the edit succeeded');
};

describe('scanFontCss', () => {
  it('reads every face of a Japanese family from Google Fonts', () => {
    const { faces, imports, diagnostics } = scanFontCss(notoSansJp);
    expect(diagnostics).toEqual([]);
    expect(imports).toEqual([]);
    expect(faces).toHaveLength(124);
    for (const face of faces) {
      expect(face.family).toBe('Noto Sans JP');
      expect(face.src).toEqual([
        {
          kind: 'url',
          url: expect.stringMatching(
            /^https:\/\/fonts\.gstatic\.com\/.+\.woff2$/,
          ),
          format: 'woff2',
        },
      ]);
      expect(face.descriptors['font-weight'].value).toBe('400');
      expect(face.descriptors['unicode-range'].value).toMatch(/^U\+/);
      expect(notoSansJp.slice(face.start, face.end)).toMatch(
        /^@font-face \{[\s\S]*\}$/,
      );
    }
    const latin = faces.at(-1);
    expect(latin?.descriptors['unicode-range'].value).toBe(
      'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    );
  });

  it('reads family names and sources in their various forms', () => {
    const css = String.raw`
      @font-face { font-family: My  Font; src: local(My Font), url(a.woff2) format(woff2) tech(variations); }
      @font-face { font-family: "Quote\"d\26 \
x"; src: local("Name"), url( 'b c.woff' ); }
      @font-face { font-family: A, B; src: url(c.woff2); }
      @font-face { src: url(d.woff2); }
    `;
    const faces = scanFontCss(css).faces;
    expect(faces.map((it) => it.family)).toEqual([
      'My Font',
      'Quote"d&x',
      undefined,
      undefined,
    ]);
    expect(faces[0].src).toEqual([
      { kind: 'local', name: 'My Font' },
      { kind: 'url', url: 'a.woff2', format: 'woff2', tech: 'variations' },
    ]);
    expect(faces[1].src).toEqual([
      { kind: 'local', name: 'Name' },
      { kind: 'url', url: 'b c.woff' },
    ]);
  });

  it('reads the technologies of a source as CSS names them', () => {
    const css = String.raw`@font-face { font-family: A; src:
      url(a.woff2) tech(variations),
      url(b.woff2) tech( COLOR-colrv1 ,palettes,v\61riations ),
      url(c.woff2) format(woff2),
      url(d.woff2) format("x\"y"); }`;
    const { faces, diagnostics } = scanFontCss(css);
    expect(faces[0].src).toEqual([
      { kind: 'url', url: 'a.woff2', tech: 'variations' },
      {
        kind: 'url',
        url: 'b.woff2',
        tech: 'color-COLRv1, palettes, variations',
      },
      { kind: 'url', url: 'c.woff2', format: 'woff2' },
      { kind: 'url', url: 'd.woff2', format: 'x"y' },
    ]);
    expect(diagnostics).toEqual([]);
  });

  it.each([
    ['a string', 'tech("variations")'],
    [
      'a string that closes the rule',
      'tech("x)} body{outline:5px solid red} @font-face{font-family:Y;src:url(b")',
    ],
    ['a semicolon', 'tech(variations;color-SVG)'],
    ['braces', 'tech({variations})'],
    ['a nested function', 'tech(x(variations))'],
    ['an unknown name', 'tech(variation)'],
    ['names without commas', 'tech(variations palettes)'],
    ['a trailing comma', 'tech(variations,)'],
    ['no name', 'tech()'],
    ['several formats', 'format(woff2, woff)'],
    ['an unknown format name', 'format(woff2-variations)'],
    ['tech() before format()', 'tech(variations) format(woff2)'],
    ['format() twice', 'format(woff2) format(woff)'],
    ['another function', 'foo(woff2)'],
    ['another value', 'woff2'],
  ])('leaves out a source with %s in its hints', (_, hint) => {
    const css = `@font-face { font-family: A; src: url(a.woff2) ${hint}, url(b.woff2); }`;
    const { faces, diagnostics } = scanFontCss(css);
    expect(faces[0].src).toEqual([{ kind: 'url', url: 'b.woff2' }]);
    expect(faces[0].ignoredSrc).toEqual([{ kind: 'url', url: 'a.woff2' }]);
    expect(diagnostics).toContainEqual({
      code: 'invalid-font-src',
      offset: css.indexOf('src:') + 4,
    });
  });

  it('leaves out local() followed by hints', () => {
    const css =
      '@font-face { font-family: A; src: local(A) format(woff2), url(b.woff2); }';
    const { faces, diagnostics } = scanFontCss(css);
    expect(faces[0].src).toEqual([{ kind: 'url', url: 'b.woff2' }]);
    expect(faces[0].ignoredSrc).toEqual([{ kind: 'local', name: 'A' }]);
    expect(diagnostics).toContainEqual({
      code: 'invalid-font-src',
      offset: css.indexOf('src:') + 4,
    });
  });

  it('keeps the last valid declaration of a descriptor', () => {
    const [face] = scanFontCss(
      '@font-face{font-family:A;font-weight:300;font-weight:700;font-weight:900!important;src:url(a.woff2)}',
    ).faces;
    expect(face.descriptors['font-weight'].value).toBe('700');
  });

  it('tolerates CSS in the middle of an edit', () => {
    const css =
      '@import url("https://a.test/x.css");\n@font-face { font-family: "A"; src: url(a.woff2';
    const { faces, imports, diagnostics } = scanFontCss(css);
    expect(imports.map((it) => it.url)).toEqual(['https://a.test/x.css']);
    expect(faces.map((it) => it.family)).toEqual(['A']);
    expect(faces[0].src).toEqual([{ kind: 'url', url: 'a.woff2' }]);
    expect(diagnostics.length).toBeGreaterThan(0);
  });

  it('only takes imports and faces at the top level', () => {
    const css = `@charset "utf-8";
@layer base;
@import "a.css";
@media print { @import "b.css"; @font-face { font-family: B; src: url(b.woff2); } }
@import "c.css";`;
    const { imports, faces } = scanFontCss(css);
    expect(imports.map((it) => [it.url, it.effective])).toEqual([
      ['a.css', true],
      ['c.css', false],
    ]);
    expect(faces).toEqual([]);
  });
});

describe('addStylesheetImport', () => {
  const url = 'https://fonts.example.test/css2?family=A&display=swap';
  const rule = `@import url("${url}");`;

  it('starts an empty stylesheet', () => {
    expect(addStylesheetImport('', url)).toBe(`${rule}\n`);
  });

  it('goes after the existing imports', () => {
    const css = '@charset "utf-8";\n@import "a.css";\n\n.a { color: red; }\n';
    expect(addStylesheetImport(css, url)).toBe(
      `@charset "utf-8";\n@import "a.css";\n${rule}\n\n.a { color: red; }\n`,
    );
  });

  it('goes before the first rule, below a detached leading comment', () => {
    const css =
      '/* license */\n\n@font-face { font-family: A; src: url(a.woff2); }\n';
    expect(addStylesheetImport(css, url)).toBe(
      `/* license */\n${rule}\n\n@font-face { font-family: A; src: url(a.woff2); }\n`,
    );
    expect(addStylesheetImport('.a { color: red; }', url)).toBe(
      `${rule}\n\n.a { color: red; }`,
    );
    expect(addStylesheetImport('.a{}', url)).toBe(`${rule}.a{}`);
  });

  it('does not import a URL twice', () => {
    const css = `${rule}\n`;
    expect(addStylesheetImport(css, url)).toBe(css);
  });

  it('does not import a URL the stylesheet spells another way', () => {
    const css =
      '@import url(//fonts.example.test/css2?family=A&display=swap);\n';
    expect(addStylesheetImport(css, url)).toBe(css);
  });
});

describe('setStylesheetImportUrl and removeStylesheetImport', () => {
  const css = `@import url(old.css) print;\n@import "keep.css";\n\n.a {}\n`;

  it('replaces only the URL', () => {
    expect(setStylesheetImportUrl(css, 0, 'https://x.test/a"b.css')).toBe(
      `@import url("https://x.test/a\\"b.css") print;\n@import "keep.css";\n\n.a {}\n`,
    );
    const at = css.indexOf('@import "keep.css"');
    expect(setStylesheetImportUrl(css, at, 'new.css')).toBe(
      `@import url(old.css) print;\n@import "new.css";\n\n.a {}\n`,
    );
  });

  it('removes the whole lines of the rule', () => {
    expect(removeStylesheetImport(css, 0)).toBe(
      '@import "keep.css";\n\n.a {}\n',
    );
  });

  it('reports a rule that is not there', () => {
    expectEditError(() => removeStylesheetImport(css, 1), 'not-found');
    expectEditError(() => setStylesheetImportUrl(css, 1, 'x.css'), 'not-found');
  });
});

describe('addFontFace', () => {
  const face = {
    family: 'My "Font"',
    src: [
      { kind: 'local', name: 'My Font' } as const,
      { kind: 'url', url: 'assets/a.woff2', format: 'woff2' } as const,
    ],
    descriptors: { 'font-weight': '400 700', 'unicode-range': 'U+3000-30FF' },
  };
  const rule = [
    '@font-face {',
    '  font-family: "My \\"Font\\"";',
    '  src: local("My Font"), url("assets/a.woff2") format("woff2");',
    '  font-weight: 400 700;',
    '  unicode-range: U+3000-30FF;',
    '}',
  ].join('\n');

  it('starts an empty stylesheet', () => {
    expect(addFontFace('', face)).toBe(`${rule}\n`);
  });

  it('goes after the last face, leaving the rest as it is', () => {
    const css = `@import "a.css";\n\n@font-face {\n  font-family: B;\n  src: url(b.woff2);\n}\n\n.a { color: red; }\n`;
    const out = addFontFace(css, face);
    const end = css.indexOf('}\n') + 1;
    expect(out).toBe(`${css.slice(0, end)}\n${rule}${css.slice(end)}`);
    expect(scanFontCss(out).faces.map((it) => it.family)).toEqual([
      'B',
      'My "Font"',
    ]);
  });

  it('follows the layout of the stylesheet', () => {
    expect(addFontFace('.a{color:red}', { family: 'A', src: face.src })).toBe(
      '.a{color:red}@font-face{font-family:"A";src:local("My Font"), url("assets/a.woff2") format("woff2")}',
    );
    expect(
      addFontFace('.a {\r\n\tcolor: red;\r\n}\r\n', {
        family: 'A',
        src: [{ kind: 'url', url: 'a.woff2' }],
      }),
    ).toBe(
      '.a {\r\n\tcolor: red;\r\n}\r\n\r\n@font-face {\r\n\tfont-family: "A";\r\n\tsrc: url("a.woff2");\r\n}\r\n',
    );
  });

  it('refuses what it cannot write', () => {
    expectEditError(
      () => addFontFace('', { ...face, family: ' ' }),
      'invalid-value',
    );
    expectEditError(
      () => addFontFace('', { ...face, src: [] }),
      'invalid-value',
    );
    expectEditError(
      () =>
        addFontFace('', {
          ...face,
          descriptors: { 'font-weight': '400; color: red' },
        }),
      'invalid-value',
    );
    expectEditError(
      () =>
        addFontFace('', {
          ...face,
          src: [{ kind: 'url', url: 'a.woff2', tech: 'variations) x(' }],
        }),
      'invalid-value',
    );
    expectEditError(() => addFontFace('/* open', face), 'unsafe-edit');
  });

  it('appends to a real stylesheet of 124 faces', () => {
    const out = addFontFace(notoSansJp, face);
    expect(out.startsWith(notoSansJp.trimEnd())).toBe(true);
    expect(scanFontCss(out).faces).toHaveLength(125);
  });
});

describe('updateFontFace', () => {
  const css = `/* keep */
@font-face {
  font-family: "A";
  src: url(a.woff2) format("woff2");
  font-weight: 400;
  font-weight: 700;
}

.a { font-family: A; }
`;

  it('changes descriptors in place', () => {
    expect(
      updateFontFace(css, css.indexOf('@font-face'), {
        family: 'B',
        descriptors: { 'font-weight': '100 900', 'font-display': 'swap' },
      }),
    ).toBe(`/* keep */
@font-face {
  font-family: "B";
  src: url(a.woff2) format("woff2");
  font-weight: 100 900;
  font-display: swap;
}

.a { font-family: A; }
`);
  });

  it('removes every declaration of a descriptor', () => {
    expect(
      updateFontFace(css, css.indexOf('@font-face'), {
        src: [{ kind: 'url', url: 'b.woff' }],
        descriptors: { 'font-weight': null, 'unicode-range': null },
      }),
    ).toBe(`/* keep */
@font-face {
  font-family: "A";
  src: url("b.woff");
}

.a { font-family: A; }
`);
  });

  it('edits one face among the faces of Google Fonts', () => {
    const before = scanFontCss(notoSansJp).faces;
    const target = before[60];
    const out = updateFontFace(notoSansJp, target.start, {
      descriptors: { 'font-display': 'block', 'font-weight': '700' },
    });
    const after = scanFontCss(out).faces;
    expect(after).toHaveLength(124);
    expect(after[60].descriptors['font-display'].value).toBe('block');
    expect(after[60].descriptors['font-weight'].value).toBe('700');
    expect(out.slice(0, target.start)).toBe(notoSansJp.slice(0, target.start));
    expect(out.slice(after[61].start)).toBe(notoSansJp.slice(before[61].start));
  });

  it('refuses edits it cannot make', () => {
    expectEditError(() => updateFontFace(css, 0, { family: 'B' }), 'not-found');
    expectEditError(
      () =>
        updateFontFace(css, css.indexOf('@font-face'), {
          descriptors: { 'font-weight': '}' },
        }),
      'invalid-value',
    );
  });
});

describe('removeFontFace', () => {
  it('removes the rule and the blank line it leaves', () => {
    const css = `@font-face { font-family: A; src: url(a.woff2); }

@font-face { font-family: B; src: url(b.woff2); }

.a {}
`;
    expect(
      removeFontFace(css, css.indexOf('@font-face { font-family: B')),
    ).toBe(
      `@font-face { font-family: A; src: url(a.woff2); }

.a {}
`,
    );
  });

  it('removes one face of Google Fonts, leaving the others', () => {
    const [first, second] = scanFontCss(notoSansJp).faces;
    const out = removeFontFace(notoSansJp, first.start);
    expect(out).toBe(notoSansJp.slice(second.start));
    expect(scanFontCss(out).faces).toHaveLength(123);
  });
});

describe('swapFontFaces', () => {
  const css = `@font-face {
  font-family: "A";
  src: url(a.woff2);
}
/* between */
.a { font-family: A; }

@font-face{font-family:"A";src:url(kana.woff2);unicode-range:U+3041-30FF}
`;
  const [first, second] = scanFontCss(css).faces.map((it) => it.start);

  it('swaps the rules, leaving what is around them', () => {
    const out = swapFontFaces(css, second, first);
    expect(
      out,
    ).toBe(`@font-face{font-family:"A";src:url(kana.woff2);unicode-range:U+3041-30FF}
/* between */
.a { font-family: A; }

@font-face {
  font-family: "A";
  src: url(a.woff2);
}
`);
    const faces = scanFontCss(out).faces;
    expect(swapFontFaces(out, faces[0].start, faces[1].start)).toBe(css);
  });

  it('reports a rule that is not there', () => {
    expectEditError(() => swapFontFaces(css, first, first + 1), 'not-found');
    expect(swapFontFaces(css, first, first)).toBe(css);
  });
});

describe('copies', () => {
  const url = 'https://fonts.example.test/css2?family=Noto+Sans+JP';
  const kana = {
    family: 'Mix',
    src: [{ kind: 'url', url: 'https://files.example.test/119.woff2' }],
    descriptors: { 'font-weight': '400', 'unicode-range': 'U+3041-307F' },
  } as const;
  const latin = {
    family: 'Mix',
    src: [{ kind: 'url', url: 'https://files.example.test/123.woff2' }],
    descriptors: { 'font-weight': '400', 'unicode-range': 'U+20-7E' },
  } as const;
  const base = `@font-face {
  font-family: "Mix";
  src: url(fonts/a.woff2);
}
`;

  it('writes the rules between comments that keep them together', () => {
    const out = addFontCopy(base, {
      url,
      selection: ['kana', 'latin'],
      faces: [kana, latin],
    });
    expect(out).toBe(`${base}/* Copied from ${url} for kana, latin */
@font-face {
  font-family: "Mix";
  src: url("https://files.example.test/119.woff2");
  font-weight: 400;
  unicode-range: U+3041-307F;
}
@font-face {
  font-family: "Mix";
  src: url("https://files.example.test/123.woff2");
  font-weight: 400;
  unicode-range: U+20-7E;
}
/* End of copy from ${url} */
`);
    const { faces, copies } = scanFontCss(out);
    expect(copies).toEqual([
      {
        url,
        selection: ['kana', 'latin'],
        start: base.length,
        end: out.length - 1,
        faces: [1, 2],
      },
    ]);
    expect(faces).toHaveLength(3);
  });

  it('adds faces after a copy, not into it', () => {
    const copied = addFontCopy(base, {
      url,
      selection: ['all'],
      faces: [kana],
    });
    const out = addFontFace(copied, latin);
    expect(out.startsWith(copied)).toBe(true);
    expect(scanFontCss(out).copies[0].faces).toEqual([1]);
    expect(scanFontCss(out).faces).toHaveLength(3);
  });

  it('removes a copy whole', () => {
    const copied = addFontCopy(base, {
      url,
      selection: ['kana'],
      faces: [kana, latin],
    });
    const at = scanFontCss(copied).copies[0].start;
    expect(removeFontCopy(copied, at)).toBe(base);
    expectEditError(() => removeFontCopy(copied, at + 1), 'not-found');
  });

  it('swaps a copy with a face', () => {
    const copied = addFontCopy(base, {
      url,
      selection: ['kana'],
      faces: [kana],
    });
    const { faces, copies } = scanFontCss(copied);
    const out = swapFontFaces(copied, faces[0].start, copies[0].start);
    const swapped = scanFontCss(out);
    expect(swapped.copies[0].start).toBe(0);
    expect(swapped.copies[0].faces).toEqual([0]);
    expect(swapped.faces[1].src).toEqual([
      { kind: 'url', url: 'fonts/a.woff2' },
    ]);
    // A rule of a copy moves only with the copy
    expectEditError(
      () => swapFontFaces(copied, faces[0].start, faces[1].start),
      'not-found',
    );
  });

  it('reads no copy where the CSS around the rules changed', () => {
    const rule = '@font-face{font-family:"Mix";src:url(a.woff2)}';
    const other = '@font-face{font-family:"Other";src:url(b.woff2)}';
    const start = `/* Copied from ${url} for kana */`;
    const end = `/* End of copy from ${url} */`;
    const copiesOf = (css: string) => scanFontCss(css).copies.length;
    expect(copiesOf(`${start}\n${rule}\n/* note */\n${rule}\n${end}`)).toBe(1);
    expect(copiesOf(`${start}\n${rule}\n${end.replace(url, 'x')}`)).toBe(0);
    expect(copiesOf(`${start}\n${rule}\n.a{}\n${rule}\n${end}`)).toBe(0);
    expect(copiesOf(`${start}\n${rule}\n${other}\n${end}`)).toBe(0);
    expect(copiesOf(`${start}\n${end}`)).toBe(0);
    expect(copiesOf(`${start}\n${rule}`)).toBe(0);
    expect(copiesOf(`${start.replace('kana', 'Kana!')}\n${rule}\n${end}`)).toBe(
      0,
    );
  });

  it('refuses what the comments could not hold', () => {
    for (const copy of [
      { url: 'https://a.test/x y', selection: ['all'], faces: [kana] },
      { url: 'https://a.test/*/', selection: ['all'], faces: [kana] },
      { url, selection: [], faces: [kana] },
      { url, selection: ['all'], faces: [] },
      { url, selection: ['all'], faces: [kana, { ...latin, family: 'Other' }] },
    ]) {
      expectEditError(() => addFontCopy(base, copy), 'invalid-value');
    }
  });
});
