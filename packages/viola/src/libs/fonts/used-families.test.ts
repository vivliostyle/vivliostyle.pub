import { describe, expect, it } from 'vitest';

import { collectUsedFontFamilies } from './used-families';

describe('collectUsedFontFamilies', () => {
  it('reads the names of font-family values, nested rules included', () => {
    const css = `body { font-family: "Hiragino Mincho ProN", serif; }
@media print {
  h1 { font-family: 'Gen Shin Gothic P', sans-serif; }
}
@page { @top-center { font-family: Georgia; } }
`;
    expect(collectUsedFontFamilies([{ path: 'style.css', css }])).toEqual([
      { name: 'Hiragino Mincho ProN', paths: ['style.css'] },
      { name: 'Gen Shin Gothic P', paths: ['style.css'] },
      { name: 'Georgia', paths: ['style.css'] },
    ]);
  });

  it('reads the custom properties that hold a font-family', () => {
    const css = `:root {
  --vs-font-family: "Yu Mincho", serif;
  --vs-heading-font-family: Hiragino Sans, var(--vs-font-family);
  --font-family-code: Menlo;
  --vs-font-size: 10pt;
  --font-familyish: "Not A Font";
}`;
    expect(
      collectUsedFontFamilies([{ path: 'custom.css', css }]).map(
        (it) => it.name,
      ),
    ).toEqual(['Yu Mincho', 'Hiragino Sans', 'Menlo']);
  });

  it('leaves out the families that @font-face rules define', () => {
    const css = `@font-face { font-family: "My Font"; src: url(my.woff2); }
p { font-family: "My Font", "Other"; }`;
    expect(collectUsedFontFamilies([{ path: 'a.css', css }])).toEqual([
      { name: 'My Font', paths: ['a.css'] },
      { name: 'Other', paths: ['a.css'] },
    ]);
  });

  it('leaves out keywords, functions and declarations CSS ignores', () => {
    const css = `p { font-family: system-ui, var(--x), inherit; }
q { font-family: "Broken" !important); }
r { font-family: ; }`;
    expect(collectUsedFontFamilies([{ path: 'a.css', css }])).toEqual([]);
  });

  it('gathers a name across stylesheets, ignoring case', () => {
    expect(
      collectUsedFontFamilies([
        { path: 'fonts.css', css: 'p { font-family: "Hiragino Sans"; }' },
        { path: 'custom.css', css: 'h1 { font-family: hiragino sans; }' },
        { path: 'cover.css', css: 'h1 { font-family: "HIRAGINO SANS"; }' },
        { path: 'custom.css', css: 'h2 { font-family: "Hiragino Sans"; }' },
      ]),
    ).toEqual([
      {
        name: 'Hiragino Sans',
        paths: ['fonts.css', 'custom.css', 'cover.css'],
      },
    ]);
  });
});
