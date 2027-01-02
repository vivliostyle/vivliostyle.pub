import { describe, expect, it } from 'vitest';

import type { CodePointRanges } from './file/cmap';
import {
  assignCompositeFaces,
  faceCodePoints,
  groupCompositeFaces,
  knownCodePoints,
  overriddenFaces,
} from './font-composition';
import { ALL_CODE_POINTS } from './unicode-range';

describe('faceCodePoints', () => {
  it('gives a face without a range every code point', () => {
    expect(faceCodePoints({})).toEqual(ALL_CODE_POINTS);
    expect(faceCodePoints({ 'unicode-range': 'kana' })).toEqual(
      ALL_CODE_POINTS,
    );
    expect(faceCodePoints({ 'unicode-range': 'U+3041-3096' })).toEqual([
      [0x3041, 0x3096],
    ]);
  });
});

describe('knownCodePoints', () => {
  const kana = { 'unicode-range': 'U+3041-30FF' };

  it('leaves out what the range covers but the font lacks', () => {
    expect(
      knownCodePoints(kana, [
        [0x20, 0x7e],
        [0x3041, 0x3096],
      ]),
    ).toEqual([[0x3041, 0x3096]]);
    expect(knownCodePoints(kana, [[0x20, 0x7e]])).toEqual([]);
  });

  it('goes by the one that is known', () => {
    expect(knownCodePoints(kana, undefined)).toEqual([[0x3041, 0x30ff]]);
    expect(knownCodePoints({}, [[0x20, 0x7e]])).toEqual([[0x20, 0x7e]]);
    expect(knownCodePoints({}, undefined)).toBeUndefined();
  });

  it('ignores a range CSS drops', () => {
    const invalid = { 'unicode-range': 'kana' };
    expect(knownCodePoints(invalid, [[0x20, 0x7e]])).toEqual([[0x20, 0x7e]]);
    expect(knownCodePoints(invalid, undefined)).toBeUndefined();
  });
});

describe('groupCompositeFaces', () => {
  it('groups the faces that differ only in their ranges', () => {
    const faces: { id: string; descriptors: Record<string, string> }[] = [
      { id: 'regular', descriptors: {} },
      { id: 'bold', descriptors: { 'font-weight': 'bold' } },
      {
        id: 'kana',
        descriptors: { 'font-weight': '400', 'unicode-range': 'U+3041-30FF' },
      },
      {
        id: 'bold kana',
        descriptors: { 'font-weight': '700', 'unicode-range': 'U+3041-30FF' },
      },
    ];
    expect(
      groupCompositeFaces(faces).map((group) => group.faces.map((it) => it.id)),
    ).toEqual([
      ['regular', 'kana'],
      ['bold', 'bold kana'],
    ]);
  });
});

describe('overriddenFaces', () => {
  const digits: CodePointRanges = [[0x30, 0x39]];
  const ascii: CodePointRanges = [[0x20, 0x7e]];

  it('tells a face whose every character a later one has', () => {
    expect(
      overriddenFaces([
        { codePoints: digits },
        { codePoints: ALL_CODE_POINTS, glyphs: ascii },
      ]),
    ).toEqual([true, false]);
    expect(
      overriddenFaces([
        { codePoints: ALL_CODE_POINTS, glyphs: digits },
        { codePoints: ascii, glyphs: ascii },
      ]),
    ).toEqual([true, false]);
  });

  it('keeps a face with characters the later ones lack', () => {
    expect(
      overriddenFaces([
        { codePoints: ALL_CODE_POINTS, glyphs: [[0x3041, 0x3096]] },
        { codePoints: ALL_CODE_POINTS, glyphs: ascii },
      ]),
    ).toEqual([false, false]);
  });

  it('claims nothing for a later face whose characters are not known', () => {
    expect(
      overriddenFaces([
        { codePoints: digits, glyphs: digits },
        { codePoints: ALL_CODE_POINTS },
      ]),
    ).toEqual([false, false]);
  });
});

describe('assignCompositeFaces', () => {
  it('splits text into runs by the face that shows them', () => {
    const descriptors: Record<string, string>[] = [
      {},
      { 'unicode-range': 'U+3041-30FF' },
      { 'unicode-range': 'U+30-39' },
    ];
    const faces = descriptors.map((it) => ({
      codePoints: faceCodePoints(it),
    }));
    expect(assignCompositeFaces(faces, '吾輩は猫2匹')).toEqual([
      { text: '吾輩', face: 0 },
      { text: 'は', face: 1 },
      { text: '猫', face: 0 },
      { text: '2', face: 2 },
      { text: '匹', face: 0 },
    ]);
  });

  it('passes a character a face has no glyph of to the faces before it', () => {
    expect(
      assignCompositeFaces(
        [
          { codePoints: [[0, 0x10ffff]] },
          { codePoints: [[0x41, 0x5a]], glyphs: [[0x41, 0x41]] },
        ],
        'AB',
      ),
    ).toEqual([
      { text: 'A', face: 1 },
      { text: 'B', face: 0 },
    ]);
  });

  it('leaves characters no face has to the next family', () => {
    expect(
      assignCompositeFaces([{ codePoints: [[0x41, 0x5a]] }], 'A𠮷'),
    ).toEqual([
      { text: 'A', face: 0 },
      { text: '𠮷', face: undefined },
    ]);
  });
});
