import { describe, expect, it } from 'vitest';

import {
  assignCompositeFaces,
  compositeCoverage,
  faceCodePoints,
  groupCompositeFaces,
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

describe('compositeCoverage', () => {
  it('gives the overlap to the face defined later', () => {
    const [base, latin, digits] = compositeCoverage([
      {},
      { 'unicode-range': 'U+20-7E' },
      { 'unicode-range': 'U+30-39' },
    ]);
    expect(base.effective).toEqual([
      [0, 0x1f],
      [0x7f, 0x10ffff],
    ]);
    expect(base.takenBy).toEqual([
      {
        index: 1,
        ranges: [
          [0x20, 0x2f],
          [0x3a, 0x7e],
        ],
      },
      { index: 2, ranges: [[0x30, 0x39]] },
    ]);
    expect(latin.effective).toEqual([
      [0x20, 0x2f],
      [0x3a, 0x7e],
    ]);
    expect(latin.takenBy).toEqual([{ index: 2, ranges: [[0x30, 0x39]] }]);
    expect(digits.effective).toEqual([[0x30, 0x39]]);
    expect(digits.takenBy).toEqual([]);
  });

  it('tells a face that a later one hides in full', () => {
    const [hidden] = compositeCoverage([
      { 'unicode-range': 'U+30-39' },
      { 'unicode-range': 'U+0-7F' },
    ]);
    expect(hidden.effective).toEqual([]);
  });
});

describe('assignCompositeFaces', () => {
  it('splits text into runs by the face that shows them', () => {
    const faces = compositeCoverage([
      {},
      { 'unicode-range': 'U+3041-30FF' },
      { 'unicode-range': 'U+30-39' },
    ]);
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
