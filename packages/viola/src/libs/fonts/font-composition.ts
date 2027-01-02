import { selectionKeyOf } from './face-descriptors';
import { type CodePointRanges, hasCodePoint } from './file/cmap';
import {
  ALL_CODE_POINTS,
  containsRanges,
  intersectRanges,
  parseUnicodeRange,
  unionRanges,
} from './unicode-range';

type Descriptors = Readonly<Record<string, string>>;

/** The code points a face is used for: all of them where `unicode-range` is absent or one CSS drops. */
export function faceCodePoints(descriptors: Descriptors): CodePointRanges {
  const value = descriptors['unicode-range'];
  return (value !== undefined && parseUnicodeRange(value)) || ALL_CODE_POINTS;
}

/**
 * The code points a face can show: those of its `unicode-range` that its font
 * has. `undefined` where neither is known.
 */
export function knownCodePoints(
  descriptors: Descriptors,
  glyphs: CodePointRanges | undefined,
): CodePointRanges | undefined {
  const value = descriptors['unicode-range'];
  const range = value === undefined ? undefined : parseUnicodeRange(value);
  return glyphs && range ? intersectRanges(range, glyphs) : (range ?? glyphs);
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

export interface CompositeFace {
  codePoints: CodePointRanges;
  /** The characters it has; `undefined` where that is not known. */
  glyphs?: CodePointRanges;
}

/**
 * Which faces of a composite are never used, as later ones, which win, have
 * every character they would show. A later face not known to have a character
 * is not taken to have it, as the browser would go on to the faces before it.
 */
export function overriddenFaces(faces: readonly CompositeFace[]): boolean[] {
  const result: boolean[] = [];
  let later: CodePointRanges = [];
  for (let i = faces.length - 1; i >= 0; i--) {
    const { codePoints, glyphs } = faces[i];
    const shown = glyphs ? intersectRanges(codePoints, glyphs) : codePoints;
    result[i] = shown.length > 0 && containsRanges(later, shown);
    if (glyphs) {
      later = unionRanges(later, shown);
    }
  }
  return result;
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
  faces: readonly CompositeFace[],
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
