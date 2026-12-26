import { selectionKeyOf } from './face-descriptors';
import { type CodePointRanges, hasCodePoint } from './file/cmap';
import {
  ALL_CODE_POINTS,
  intersectRanges,
  parseUnicodeRange,
  subtractRanges,
  unionRanges,
} from './unicode-range';

type Descriptors = Readonly<Record<string, string>>;

/** The code points a face is used for: all of them where `unicode-range` is absent or one CSS drops. */
export function faceCodePoints(descriptors: Descriptors): CodePointRanges {
  const value = descriptors['unicode-range'];
  return (value !== undefined && parseUnicodeRange(value)) || ALL_CODE_POINTS;
}

/**
 * Faces of a family that differ only in `unicode-range` make one composite
 * face, which the browser picks as one when matching the weight, style and
 * width of text. Groups are in the order of their first face, and the faces
 * of each in source order.
 */
export function groupCompositeFaces<F extends { descriptors: Descriptors }>(
  faces: readonly F[],
): { key: string; faces: F[] }[] {
  const groups = new Map<string, F[]>();
  for (const face of faces) {
    const key = selectionKeyOf(face.descriptors);
    const group = groups.get(key);
    if (group) {
      group.push(face);
    } else {
      groups.set(key, [face]);
    }
  }
  return [...groups].map(([key, faces]) => ({ key, faces }));
}

export interface CompositeFaceCoverage {
  codePoints: CodePointRanges;
  /** What the face is used for: its code points that no later face of the group takes. */
  effective: CodePointRanges;
  /** The code points that later faces take from it, by their index in the group. */
  takenBy: { index: number; ranges: CodePointRanges }[];
}

/**
 * Where faces of a composite overlap, the face defined later wins: the
 * browser looks for a character from the last face back.
 */
export function compositeCoverage(
  faces: readonly Descriptors[],
): CompositeFaceCoverage[] {
  const codePoints = faces.map(faceCodePoints);
  const effective: CodePointRanges[] = [];
  let later: CodePointRanges = [];
  for (let i = faces.length - 1; i >= 0; i--) {
    effective[i] = subtractRanges(codePoints[i], later);
    later = unionRanges(later, codePoints[i]);
  }
  return codePoints.map((ranges, i) => ({
    codePoints: ranges,
    effective: effective[i],
    takenBy: effective
      .slice(i + 1)
      .map((other, j) => ({
        index: i + 1 + j,
        ranges: intersectRanges(ranges, other),
      }))
      .filter((it) => it.ranges.length > 0),
  }));
}

export interface CompositeRun {
  text: string;
  /** The index of the face in the group; `undefined` where none has the character. */
  face: number | undefined;
}

/**
 * Which face of a composite shows each character of `text`. A face whose
 * glyphs are known and lack the character passes it on to the faces before
 * it, as the browser does.
 */
export function assignCompositeFaces(
  faces: readonly { codePoints: CodePointRanges; glyphs?: CodePointRanges }[],
  text: string,
): CompositeRun[] {
  const runs: CompositeRun[] = [];
  for (const char of text) {
    const codePoint = char.codePointAt(0) as number;
    let face: number | undefined;
    for (let i = faces.length - 1; i >= 0; i--) {
      const { codePoints, glyphs } = faces[i];
      if (
        hasCodePoint(codePoints, codePoint) &&
        (!glyphs || hasCodePoint(glyphs, codePoint))
      ) {
        face = i;
        break;
      }
    }
    const last = runs.at(-1);
    if (last && last.face === face) {
      last.text += char;
    } else {
      runs.push({ text: char, face });
    }
  }
  return runs;
}
