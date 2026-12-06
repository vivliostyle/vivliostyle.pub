import { describe, expect, it } from 'vitest';

import {
  type FontFamilyEntry,
  familyEntry,
  genericEntry,
  needsQuotes,
  parseFontFamilyValue,
  readTypedEntries,
  serializeFontFamilyValue,
} from './font-family-value';

const names = (value: string) => {
  const parsed = parseFontFamilyValue(value);
  return parsed.kind === 'list'
    ? parsed.entries.map(({ kind, name }) => `${kind}:${name}`)
    : parsed.kind;
};

const entriesOf = (value: string): FontFamilyEntry[] => {
  const parsed = parseFontFamilyValue(value);
  if (parsed.kind !== 'list') {
    throw new Error(`not a list: ${value}`);
  }
  return parsed.entries;
};

describe('parseFontFamilyValue', () => {
  it('reads quoted names, identifier sequences and generic families', () => {
    expect(
      names(`"Noto Serif JP", 'Yu Mincho', Hiragino Mincho ProN, serif`),
    ).toMatchInlineSnapshot(`
        [
          "family:Noto Serif JP",
          "family:Yu Mincho",
          "family:Hiragino Mincho ProN",
          "generic:serif",
        ]
      `);
  });

  it('reads an empty value as an empty list', () => {
    expect(names('')).toEqual([]);
    expect(names('  ')).toEqual([]);
  });

  it('reads generic families case-insensitively, but not quoted ones', () => {
    expect(names('Sans-Serif, "serif", ui-monospace')).toEqual([
      'generic:sans-serif',
      'family:serif',
      'generic:ui-monospace',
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

  it('ignores comments', () => {
    expect(names('/* body */ "A" /* , */, serif /* last */')).toEqual([
      'family:A',
      'generic:serif',
    ]);
  });

  it('keeps commas inside strings', () => {
    expect(names(`"A, B", C`)).toEqual(['family:A, B', 'family:C']);
  });

  it.each([
    ['var(--font), serif'],
    ['"A", var(--fallback, serif)'],
    ['inherit'],
    ['A, initial'],
    ['Default Font'],
    ['A, , B'],
    ['A, B,'],
    [', A'],
    ['/* only a comment */, A'],
    ['"A" "B"'],
    ['12px Font'],
    ['"unclosed'],
    ['generic(kai)'],
  ])('reads %s as text', (value) => {
    expect(parseFontFamilyValue(value)).toEqual({ kind: 'text' });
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
        genericEntry('serif'),
      ]),
    ).toBe(
      String.raw`Noto Serif JP, "M PLUS 1p", "serif", "A \"quoted\" name", serif`,
    );
  });

  it('writes an empty list as an empty value', () => {
    expect(serializeFontFamilyValue([])).toBe('');
  });

  it('writes the entries that did not change as they were written', () => {
    const entries = entriesOf(`'Noto Serif JP',SERIF,  "Yu Mincho"`);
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
    const original = `'Noto Serif JP' /* body */ ,serif`;
    expect(serializeFontFamilyValue(entriesOf(original), original)).toBe(
      original,
    );
  });

  it('returns the original value once the entries are back in its order', () => {
    const original = `A,B`;
    const [a, b] = entriesOf(original);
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
      genericEntry('monospace'),
    ];
    const parsed = parseFontFamilyValue(serializeFontFamilyValue(entries));
    expect(parsed).toMatchObject({
      kind: 'list',
      entries: entries.map(({ kind, name }) => ({ kind, name })),
    });
  });
});

describe('readTypedEntries', () => {
  it('reads a list as written in CSS', () => {
    expect(readTypedEntries(`"Noto Sans JP", sans-serif`)).toEqual([
      familyEntry('Noto Sans JP'),
      genericEntry('sans-serif'),
    ]);
  });

  it('takes anything else as one name', () => {
    expect(readTypedEntries('  M PLUS  1p ')).toEqual([
      familyEntry('M PLUS 1p'),
    ]);
  });

  it('reads nothing of blank text', () => {
    expect(readTypedEntries('  ')).toEqual([]);
  });
});
