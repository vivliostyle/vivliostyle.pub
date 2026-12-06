import { describe, expect, it } from 'vitest';

import {
  type FontFamilyEntry,
  familyEntry,
  fontFamilyEntryKey,
  needsQuotes,
  parseFontFamilyValue,
  readTypedEntries,
  serializeFontFamilyValue,
} from './font-family-value';

const describeEntry = (entry: FontFamilyEntry) =>
  entry.kind === 'family' ? `family:${entry.name}` : `value:${entry.text}`;

const names = (value: string) => parseFontFamilyValue(value).map(describeEntry);

const typed = (text: string) => readTypedEntries(text).map(describeEntry);

const value = (text: string): FontFamilyEntry => ({ kind: 'value', text });

describe('parseFontFamilyValue', () => {
  it('reads quoted names and identifier sequences as families, and keywords as CSS', () => {
    expect(
      names(`"Noto Serif JP", 'Yu Mincho', Hiragino Mincho ProN, serif`),
    ).toMatchInlineSnapshot(`
        [
          "family:Noto Serif JP",
          "family:Yu Mincho",
          "family:Hiragino Mincho ProN",
          "value:serif",
        ]
      `);
  });

  it('reads an empty value as an empty list', () => {
    expect(names('')).toEqual([]);
    expect(names('  ')).toEqual([]);
  });

  it('reads generic families in any case as CSS, but not quoted ones', () => {
    expect(names('Sans-Serif, "serif", ui-monospace')).toEqual([
      'value:Sans-Serif',
      'family:serif',
      'value:ui-monospace',
    ]);
  });

  it('unescapes names', () => {
    expect(names(String.raw`"A \"B\"", Foo\ Bar, \@at`)).toEqual([
      'family:A "B"',
      'family:Foo Bar',
      'family:@at',
    ]);
  });

  it('collapses the spaces between identifiers', () => {
    expect(names('Noto   Sans\n JP')).toEqual(['family:Noto Sans JP']);
  });

  it('ignores comments around names', () => {
    expect(names('/* body */ "A" /* , */, serif /* last */')).toEqual([
      'family:A',
      'value:serif /* last */',
    ]);
  });

  it('keeps commas inside strings and functions', () => {
    expect(names(`"A, B", var(--fallback, serif), C`)).toEqual([
      'family:A, B',
      'value:var(--fallback, serif)',
      'family:C',
    ]);
  });

  it('drops empty entries', () => {
    expect(names('A, , B,')).toEqual(['family:A', 'family:B']);
  });

  it.each([
    ['inherit'],
    ['generic(kai)'],
    ['Default Font'],
    ['"A" "B"'],
    ['12px Font'],
    ['"unclosed'],
    ['/* only a comment */'],
  ])('keeps %s as CSS', (text) => {
    expect(parseFontFamilyValue(text)).toEqual([value(text)]);
  });
});

describe('readTypedEntries', () => {
  it('reads keywords and functions as CSS', () => {
    expect(
      typed('serif, Inherit, var(--font-sans), generic(kai), env(x)'),
    ).toEqual([
      'value:serif',
      'value:Inherit',
      'value:var(--font-sans)',
      'value:generic(kai)',
      'value:env(x)',
    ]);
  });

  it('reads anything else as a family name', () => {
    expect(
      typed(
        `Noto Sans JP, "serif", M PLUS  1p, Default, Foo\\ Bar, Foo (Bold), "A, B"`,
      ),
    ).toEqual([
      'family:Noto Sans JP',
      'family:serif',
      'family:M PLUS 1p',
      'family:Default',
      'family:Foo Bar',
      'family:Foo (Bold)',
      'family:A, B',
    ]);
  });

  it('reads nothing of blank text', () => {
    expect(typed('  ')).toEqual([]);
    expect(typed(' , ')).toEqual([]);
  });
});

describe('needsQuotes', () => {
  it.each([
    ['Noto Sans JP', false],
    ['游明朝', false],
    ['M PLUS 1p', true],
    ['Font 2', true],
    ['serif', true],
    ['Serif', true],
    ['My serif', false],
    ['inherit', true],
    ['My Default Font', true],
    ['A&B', true],
    ['  padded', true],
    ['two  spaces', true],
    ['-dash', false],
    ['-1', true],
    ['--custom', true],
    ['', true],
  ])('%s: %s', (name, expected) => {
    expect(needsQuotes(name)).toBe(expected);
  });
});

describe('serializeFontFamilyValue', () => {
  it('quotes only the names that need it', () => {
    expect(
      serializeFontFamilyValue([
        familyEntry('Noto Serif JP'),
        familyEntry('M PLUS 1p'),
        familyEntry('serif'),
        familyEntry('A "quoted" name'),
        value('serif'),
        value('var(--x)'),
      ]),
    ).toBe(
      String.raw`Noto Serif JP, "M PLUS 1p", "serif", "A \"quoted\" name", serif, var(--x)`,
    );
  });

  it('writes an empty list as an empty value', () => {
    expect(serializeFontFamilyValue([])).toBe('');
  });

  it('writes the entries that did not change as they were written', () => {
    const entries = parseFontFamilyValue(`'Noto Serif JP',SERIF,  "Yu Mincho"`);
    expect(
      serializeFontFamilyValue([
        entries[2],
        familyEntry('M PLUS 1p'),
        entries[0],
        entries[1],
      ]),
    ).toBe(`"Yu Mincho", "M PLUS 1p", 'Noto Serif JP', SERIF`);
  });

  it('returns the original value when no entry changed', () => {
    const original = `'Noto Serif JP' /* body */ ,serif, , 12px Font`;
    expect(
      serializeFontFamilyValue(parseFontFamilyValue(original), original),
    ).toBe(original);
  });

  it('returns the original value once the entries are back in its order', () => {
    const original = `A,B`;
    const [a, b] = parseFontFamilyValue(original);
    expect(serializeFontFamilyValue([b, a], original)).toBe('B, A');
    expect(serializeFontFamilyValue([a, b], original)).toBe(original);
  });

  it('reads back what it writes', () => {
    const entries = [
      familyEntry('serif'),
      familyEntry('Font 2'),
      familyEntry('A, B'),
      familyEntry(String.raw`back\slash`),
      familyEntry('改行\nを含む'),
      value('monospace'),
    ];
    expect(
      parseFontFamilyValue(serializeFontFamilyValue(entries)).map(
        describeEntry,
      ),
    ).toEqual(entries.map(describeEntry));
  });
});

describe('fontFamilyEntryKey', () => {
  it('ignores the case of names and keywords, but not of custom properties', () => {
    expect(fontFamilyEntryKey(familyEntry('Noto Sans'))).toBe(
      fontFamilyEntryKey(familyEntry('noto sans')),
    );
    expect(fontFamilyEntryKey(value('Serif'))).toBe(
      fontFamilyEntryKey(value('serif')),
    );
    expect(fontFamilyEntryKey(value('var(--Body)'))).not.toBe(
      fontFamilyEntryKey(value('var(--body)')),
    );
  });
});
