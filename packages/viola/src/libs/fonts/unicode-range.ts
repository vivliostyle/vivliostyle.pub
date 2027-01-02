import type { CodePointRanges } from './file/cmap';

export const MAX_CODE_POINT = 0x10ffff;

export const ALL_CODE_POINTS: CodePointRanges = [[0, MAX_CODE_POINT]];

const UNICODE_RANGE = /^u\+([0-9a-f?]{1,6})(?:-([0-9a-f]{1,6}))?$/i;

/** Sorts the ranges and merges those that overlap or touch. */
export function normalizeRanges(
  ranges: Iterable<readonly [number, number]>,
): CodePointRanges {
  const sorted = [...ranges]
    .filter(([start, end]) => start <= end)
    .sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const [start, end] of sorted) {
    const last = merged.at(-1);
    if (last && last[1] + 1 >= start) {
      last[1] = Math.max(last[1], end);
    } else {
      merged.push([start, end]);
    }
  }
  return merged;
}

function readToken(token: string): [number, number] | undefined {
  const match = token.trim().match(UNICODE_RANGE);
  if (!match) {
    return;
  }
  const [, first, last] = match;
  // Wildcards end the value and take no range after them
  if (first.includes('?') && (last || /\?[^?]/.test(first))) {
    return;
  }
  const start = Number.parseInt(first.replace(/\?/g, '0'), 16);
  const end = Number.parseInt(last ?? first.replace(/\?/g, 'f'), 16);
  if (start > end || start > MAX_CODE_POINT) {
    return;
  }
  return [start, Math.min(end, MAX_CODE_POINT)];
}

/**
 * Reads the value of `unicode-range`. `undefined` for a value CSS would drop,
 * which leaves the face every character.
 */
export function parseUnicodeRange(value: string): CodePointRanges | undefined {
  const ranges: [number, number][] = [];
  for (const token of value.replace(/\/\*[\s\S]*?\*\//g, ' ').split(',')) {
    const range = readToken(token);
    if (!range) {
      return;
    }
    ranges.push(range);
  }
  return normalizeRanges(ranges);
}

/**
 * Reads ranges typed by hand, which may be separated by spaces as well as
 * commas. `invalid` lists the tokens CSS would not read.
 */
export function readUnicodeRangeInput(text: string): {
  ranges: CodePointRanges;
  invalid: string[];
} {
  const ranges: [number, number][] = [];
  const invalid: string[] = [];
  for (const token of text.split(/[\s,]+/)) {
    if (token === '') {
      continue;
    }
    const range = readToken(token);
    if (range) {
      ranges.push(range);
    } else {
      invalid.push(token);
    }
  }
  return { ranges: normalizeRanges(ranges), invalid };
}

const hex = (codePoint: number) =>
  codePoint.toString(16).toUpperCase().padStart(4, '0');

/** The value of `unicode-range` for normalized ranges; empty for none. */
export function formatUnicodeRange(ranges: CodePointRanges): string {
  return ranges
    .map(([start, end]) =>
      start === end ? `U+${hex(start)}` : `U+${hex(start)}-${hex(end)}`,
    )
    .join(', ');
}

export function unionRanges(...lists: CodePointRanges[]): CodePointRanges {
  return normalizeRanges(lists.flat());
}

export function intersectRanges(
  a: CodePointRanges,
  b: CodePointRanges,
): CodePointRanges {
  const result: [number, number][] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    const start = Math.max(a[i][0], b[j][0]);
    const end = Math.min(a[i][1], b[j][1]);
    if (start <= end) {
      result.push([start, end]);
    }
    if (a[i][1] < b[j][1]) {
      i++;
    } else {
      j++;
    }
  }
  return result;
}

export function subtractRanges(
  from: CodePointRanges,
  ranges: CodePointRanges,
): CodePointRanges {
  const result: [number, number][] = [];
  let j = 0;
  for (const [rangeStart, end] of from) {
    let start = rangeStart;
    while (j < ranges.length && ranges[j][1] < start) {
      j++;
    }
    let k = j;
    while (k < ranges.length && ranges[k][0] <= end && start <= end) {
      const [cutStart, cutEnd] = ranges[k];
      if (cutStart > start) {
        result.push([start, cutStart - 1]);
      }
      start = Math.max(start, cutEnd + 1);
      k++;
    }
    if (start <= end) {
      result.push([start, end]);
    }
  }
  return result;
}

/** Whether `outer` has every code point of `inner`. */
export const containsRanges = (
  outer: CodePointRanges,
  inner: CodePointRanges,
) => subtractRanges(inner, outer).length === 0;

export const rangesEqual = (a: CodePointRanges, b: CodePointRanges) =>
  a.length === b.length &&
  a.every(([start, end], i) => start === b[i][0] && end === b[i][1]);
