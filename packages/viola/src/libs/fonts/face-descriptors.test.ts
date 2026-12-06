import { describe, expect, it } from 'vitest';

import {
  isValidDescriptorValue,
  parseFontDisplay,
  parseFontStretch,
  parseFontStyle,
  parseFontWeight,
  selectionKeyOf,
} from './face-descriptors';

describe('parseFontWeight', () => {
  it('reads keywords, numbers and ranges', () => {
    expect(parseFontWeight('normal')).toEqual([400, 400]);
    expect(parseFontWeight(' BOLD ')).toEqual([700, 700]);
    expect(parseFontWeight('350.5')).toEqual([350.5, 350.5]);
    expect(parseFontWeight('100 900')).toEqual([100, 900]);
    expect(parseFontWeight('900 100')).toEqual([100, 900]);
    expect(parseFontWeight('auto')).toBe('auto');
  });

  it('rejects what CSS would drop', () => {
    for (const value of ['0', '1001', '100 200 300', 'heavy', '', 'auto 400']) {
      expect(parseFontWeight(value), value).toBeUndefined();
    }
  });
});

describe('parseFontStretch', () => {
  it('reads keywords and percentages', () => {
    expect(parseFontStretch('condensed')).toEqual([75, 75]);
    expect(parseFontStretch('75% 125%')).toEqual([75, 125]);
    expect(parseFontStretch('auto')).toBe('auto');
    expect(parseFontStretch('75')).toBeUndefined();
    expect(parseFontStretch('-10%')).toBeUndefined();
  });
});

describe('parseFontStyle', () => {
  it('reads keywords and oblique angles', () => {
    expect(parseFontStyle('italic')).toEqual({ kind: 'italic' });
    expect(parseFontStyle('oblique')).toEqual({
      kind: 'oblique',
      angles: [14, 14],
    });
    expect(parseFontStyle('oblique 20deg 0deg')).toEqual({
      kind: 'oblique',
      angles: [0, 20],
    });
    expect(parseFontStyle('oblique 0.25turn')).toEqual({
      kind: 'oblique',
      angles: [90, 90],
    });
  });

  it('rejects what CSS would drop', () => {
    for (const value of [
      'italic 10deg',
      'oblique 91deg',
      'oblique 10',
      'slanted',
    ]) {
      expect(parseFontStyle(value), value).toBeUndefined();
    }
  });
});

describe('parseFontDisplay', () => {
  it('reads the keywords', () => {
    expect(parseFontDisplay('Swap')).toBe('swap');
    expect(parseFontDisplay('swap block')).toBeUndefined();
  });
});

describe('isValidDescriptorValue', () => {
  it('checks the descriptors it knows', () => {
    expect(isValidDescriptorValue('unicode-range', 'U+0-7F')).toBe(true);
    expect(isValidDescriptorValue('unicode-range', 'latin')).toBe(false);
    expect(isValidDescriptorValue('font-weight', '1200')).toBe(false);
    expect(isValidDescriptorValue('size-adjust', '90%')).toBeUndefined();
  });
});

describe('selectionKeyOf', () => {
  it('treats equivalent values as one', () => {
    expect(selectionKeyOf({})).toBe(
      selectionKeyOf({
        'font-weight': 'normal',
        'font-style': 'normal',
        'font-stretch': '100%',
        'unicode-range': 'U+0-7F',
        'font-display': 'swap',
      }),
    );
    expect(selectionKeyOf({ 'font-weight': 'bold' })).toBe(
      selectionKeyOf({ 'font-weight': '700 700' }),
    );
    expect(selectionKeyOf({ 'font-weight': 'heavy' })).toBe(selectionKeyOf({}));
  });

  it('tells faces apart by weight, style and width', () => {
    const faces: Record<string, string>[] = [
      {},
      { 'font-weight': '700' },
      { 'font-weight': '100 900' },
      { 'font-style': 'italic' },
      { 'font-style': 'oblique 10deg' },
      { 'font-stretch': 'condensed' },
    ];
    const keys = faces.map((it) => selectionKeyOf(it));
    expect(new Set(keys).size).toBe(keys.length);
  });
});
