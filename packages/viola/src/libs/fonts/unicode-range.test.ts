import { describe, expect, it } from 'vitest';

import {
  containsRanges,
  formatUnicodeRange,
  intersectRanges,
  normalizeRanges,
  parseUnicodeRange,
  rangesEqual,
  readUnicodeRangeInput,
  subtractRanges,
  unionRanges,
} from './unicode-range';

describe('parseUnicodeRange', () => {
  it('reads single code points, ranges and wildcards', () => {
    expect(parseUnicodeRange('U+0-7F, u+3000-303f,U+4??, U+E000')).toEqual([
      [0x0, 0x7f],
      [0x400, 0x4ff],
      [0x3000, 0x303f],
      [0xe000, 0xe000],
    ]);
  });

  it('merges ranges that overlap or touch', () => {
    expect(parseUnicodeRange('U+30-39, U+0-2F, U+35-40')).toEqual([[0, 0x40]]);
  });

  it('reads past comments', () => {
    expect(parseUnicodeRange('U+41 /* A, B */, /* C */ U+43')).toEqual([
      [0x41, 0x41],
      [0x43, 0x43],
    ]);
    expect(parseUnicodeRange('U+4/* */1')).toBeUndefined();
  });

  it('clamps a range past the last code point', () => {
    expect(parseUnicodeRange('U+10FF00-FFFFFF')).toEqual([
      [0x10ff00, 0x10ffff],
    ]);
  });

  it('drops a value CSS would drop', () => {
    expect(parseUnicodeRange('U+0-7F, latin')).toBeUndefined();
    expect(parseUnicodeRange('U+7F-0')).toBeUndefined();
    expect(parseUnicodeRange('U+4?0')).toBeUndefined();
    expect(parseUnicodeRange('U+4?-50')).toBeUndefined();
    expect(parseUnicodeRange('U+110000')).toBeUndefined();
    expect(parseUnicodeRange('')).toBeUndefined();
  });
});

describe('readUnicodeRangeInput', () => {
  it('reads ranges separated by commas or spaces', () => {
    expect(readUnicodeRangeInput(' U+30-39 u+41\nU+42,, ')).toEqual({
      ranges: [
        [0x30, 0x39],
        [0x41, 0x42],
      ],
      invalid: [],
    });
  });

  it('lists what it cannot read', () => {
    expect(readUnicodeRangeInput('U+30-39 0041 U+7F-0')).toEqual({
      ranges: [[0x30, 0x39]],
      invalid: ['0041', 'U+7F-0'],
    });
  });
});

describe('formatUnicodeRange', () => {
  it('writes what parseUnicodeRange reads back', () => {
    const ranges = normalizeRanges([
      [0x3041, 0x3096],
      [0x30, 0x30],
      [0x20000, 0x2a6df],
    ]);
    const value = formatUnicodeRange(ranges);
    expect(value).toBe('U+0030, U+3041-3096, U+20000-2A6DF');
    expect(parseUnicodeRange(value)).toEqual(ranges);
  });

  it('writes nothing for no ranges', () => {
    expect(formatUnicodeRange([])).toBe('');
  });
});

describe('set operations', () => {
  const a = normalizeRanges([
    [0, 10],
    [20, 30],
    [40, 50],
  ]);
  const b = normalizeRanges([
    [5, 25],
    [30, 30],
    [45, 60],
  ]);

  it('unites', () => {
    expect(unionRanges(a, b)).toEqual([
      [0, 30],
      [40, 60],
    ]);
    expect(unionRanges()).toEqual([]);
  });

  it('intersects', () => {
    expect(intersectRanges(a, b)).toEqual([
      [5, 10],
      [20, 25],
      [30, 30],
      [45, 50],
    ]);
    expect(intersectRanges(a, [])).toEqual([]);
  });

  it('subtracts', () => {
    expect(subtractRanges(a, b)).toEqual([
      [0, 4],
      [26, 29],
      [40, 44],
    ]);
    expect(subtractRanges(b, a)).toEqual([
      [11, 19],
      [51, 60],
    ]);
    expect(subtractRanges([[0, 100]], [[0, 100]])).toEqual([]);
    expect(
      subtractRanges(
        [[0, 100]],
        [
          [10, 20],
          [30, 40],
        ],
      ),
    ).toEqual([
      [0, 9],
      [21, 29],
      [41, 100],
    ]);
  });

  it('tells containment and equality', () => {
    expect(containsRanges(a, [[22, 28]])).toBe(true);
    expect(containsRanges(a, [[8, 22]])).toBe(false);
    expect(containsRanges(a, [])).toBe(true);
    expect(rangesEqual(a, normalizeRanges([...a]))).toBe(true);
    expect(rangesEqual(a, b)).toBe(false);
  });

  it('agrees with sets of code points', () => {
    const toSet = (ranges: readonly (readonly [number, number])[]) => {
      const set = new Set<number>();
      for (const [start, end] of ranges) {
        for (let c = start; c <= end; c++) set.add(c);
      }
      return set;
    };
    let seed = 1;
    const random = (n: number) => {
      seed = (seed * 48271) % 0x7fffffff;
      return seed % n;
    };
    const randomRanges = () =>
      normalizeRanges(
        Array.from({ length: random(6) }, () => {
          const start = random(100);
          return [start, start + random(20)] as const;
        }),
      );
    for (let i = 0; i < 200; i++) {
      const x = randomRanges();
      const y = randomRanges();
      const sx = toSet(x);
      const sy = toSet(y);
      const of = (keep: (c: number) => boolean) =>
        new Set([...sx, ...sy].filter(keep));
      expect(toSet(unionRanges(x, y))).toEqual(of(() => true));
      expect(toSet(intersectRanges(x, y))).toEqual(
        of((c) => sx.has(c) && sy.has(c)),
      );
      expect(toSet(subtractRanges(x, y))).toEqual(
        of((c) => sx.has(c) && !sy.has(c)),
      );
      expect(normalizeRanges(subtractRanges(x, y))).toEqual(
        subtractRanges(x, y),
      );
    }
  });
});
