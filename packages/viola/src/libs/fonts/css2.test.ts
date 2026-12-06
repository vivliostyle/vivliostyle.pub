import { describe, expect, it } from 'vitest';

import { buildCss2Url, describeCss2Face, parseCss2Url } from './css2';

const ORIGIN = 'https://fonts.example.test';

describe('buildCss2Url', () => {
  it('writes a family without axes as its name', () => {
    expect(
      buildCss2Url(ORIGIN, {
        families: [{ family: 'Noto Sans JP', axes: [], tuples: [] }],
        display: 'swap',
      }),
    ).toBe(`${ORIGIN}/css2?family=Noto+Sans+JP&display=swap`);
  });

  it('orders axes and tuples as the host requires', () => {
    expect(
      buildCss2Url(ORIGIN, {
        families: [
          {
            family: 'Recursive',
            axes: ['wght', 'CASL', 'slnt', 'ital'],
            tuples: [
              [700, 1, -15, 1],
              [{ min: 300, max: 1000 }, 0, { min: -15, max: 0 }, 0],
              [700, 1, -15, 1],
            ],
          },
        ],
      }),
    ).toBe(
      `${ORIGIN}/css2?family=Recursive:ital,slnt,wght,CASL@0,-15..0,300..1000,0;1,-15,700,1`,
    );
  });

  it('takes several families and a sample text', () => {
    expect(
      buildCss2Url(`${ORIGIN}/ignored/path`, {
        families: [
          { family: 'Roboto', axes: ['wght'], tuples: [[400], [700]] },
          { family: 'Noto Serif JP', axes: [], tuples: [] },
        ],
        text: 'あア&=',
      }),
    ).toBe(
      `${ORIGIN}/css2?family=Roboto:wght@400;700&family=Noto+Serif+JP&text=%E3%81%82%E3%82%A2%26%3D`,
    );
  });

  it('refuses tuples that do not match the axes', () => {
    expect(() =>
      buildCss2Url(ORIGIN, {
        families: [{ family: 'X', axes: ['wght', 'ital'], tuples: [[400]] }],
      }),
    ).toThrow();
    expect(() =>
      buildCss2Url(ORIGIN, {
        families: [{ family: 'X', axes: ['weight'], tuples: [[400]] }],
      }),
    ).toThrow();
  });
});

describe('parseCss2Url', () => {
  it('reads back what it builds', () => {
    const request = {
      families: [
        {
          family: 'Noto Sans JP',
          axes: ['ital', 'wght'],
          tuples: [
            [0, 400],
            [1, { min: 100, max: 900 }],
          ],
        },
        { family: 'Roboto Mono', axes: [], tuples: [] },
      ],
      display: 'swap',
      text: 'Hello, 世界',
    };
    expect(parseCss2Url(buildCss2Url(ORIGIN, request), ORIGIN)).toEqual(
      request,
    );
  });

  it('reads URLs as written by hand', () => {
    expect(
      parseCss2Url(
        '//fonts.example.test/css2?family=Noto%20Sans%20JP:wght@400;700&display=swap',
        ORIGIN,
      ),
    ).toEqual({
      families: [
        { family: 'Noto Sans JP', axes: ['wght'], tuples: [[400], [700]] },
      ],
      display: 'swap',
    });
    expect(
      parseCss2Url(`${ORIGIN}/css2?family=Fraunces:opsz@9..144.5`, ORIGIN),
    ).toEqual({
      families: [
        {
          family: 'Fraunces',
          axes: ['opsz'],
          tuples: [[{ min: 9, max: 144.5 }]],
        },
      ],
    });
  });

  it('rejects URLs of other hosts, paths or grammars', () => {
    const family = 'family=Roboto';
    expect(parseCss2Url(`https://other.test/css2?${family}`, ORIGIN)).toBe(
      undefined,
    );
    expect(parseCss2Url(`${ORIGIN}/css?${family}`, ORIGIN)).toBe(undefined);
    expect(parseCss2Url(`${ORIGIN}/css2?display=swap`, ORIGIN)).toBe(undefined);
    expect(parseCss2Url(`${ORIGIN}/css2?family=Roboto:400,700`, ORIGIN)).toBe(
      undefined,
    );
    expect(
      parseCss2Url(`${ORIGIN}/css2?family=Roboto:wght@400,700`, ORIGIN),
    ).toBe(undefined);
    expect(parseCss2Url('fonts/css2?family=Roboto', ORIGIN)).toBe(undefined);
    expect(parseCss2Url('not a url', ORIGIN)).toBe(undefined);
  });
});

describe('describeCss2Face', () => {
  it('maps the registered axes to descriptors', () => {
    expect(describeCss2Face([], undefined)).toEqual({
      'font-style': 'normal',
      'font-weight': '400',
    });
    expect(
      describeCss2Face(
        ['ital', 'wdth', 'wght'],
        [1, 75, { min: 100, max: 900 }],
      ),
    ).toEqual({
      'font-style': 'italic',
      'font-weight': '100 900',
      'font-stretch': '75%',
    });
  });
});
