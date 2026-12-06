/** Inclusive ranges of code points, sorted and not touching each other. */
export type CodePointRanges = readonly (readonly [number, number])[];

// Higher is better. Full-repertoire Unicode subtables come first, then BMP
// ones; a symbol subtable maps the private use area, which is still what the
// font can show.
function rankSubtable(platformId: number, encodingId: number, format: number) {
  const fullRepertoire = format === 12 || format === 13 || format === 10;
  if (platformId === 3 && encodingId === 10) return fullRepertoire ? 6 : 0;
  if (platformId === 0 && (encodingId === 4 || encodingId === 6)) {
    return fullRepertoire ? 5 : 0;
  }
  if (platformId === 3 && encodingId === 1) return 4;
  if (platformId === 0 && encodingId <= 3) return fullRepertoire ? 5 : 3;
  if (platformId === 3 && encodingId === 0) return 1;
  return 0;
}

/** The code points the font's best Unicode `cmap` subtable maps to a glyph. */
export function readCmapCodePoints(cmap: Uint8Array): CodePointRanges {
  const view = new DataView(cmap.buffer, cmap.byteOffset, cmap.byteLength);
  const numTables = view.getUint16(2);
  let best: { rank: number; offset: number } | undefined;
  for (let i = 0; i < numTables; i++) {
    const record = 4 + i * 8;
    const offset = view.getUint32(record + 4);
    const rank = rankSubtable(
      view.getUint16(record),
      view.getUint16(record + 2),
      view.getUint16(offset),
    );
    if (rank > 0 && (!best || rank > best.rank)) {
      best = { rank, offset };
    }
  }
  if (!best) {
    return [];
  }
  const ranges: [number, number][] = [];
  const add = (start: number, end: number) => {
    const last = ranges.at(-1);
    if (last && last[1] + 1 >= start) {
      last[1] = Math.max(last[1], end);
    } else {
      ranges.push([start, end]);
    }
  };
  readSubtable(view, best.offset, add);
  return normalize(ranges);
}

function readSubtable(
  view: DataView,
  offset: number,
  add: (start: number, end: number) => void,
) {
  const format = view.getUint16(offset);
  switch (format) {
    case 0:
      for (let c = 0; c < 256; c++) {
        if (view.getUint8(offset + 6 + c) !== 0) add(c, c);
      }
      return;
    case 4:
      return readFormat4(view, offset, add);
    case 6: {
      const first = view.getUint16(offset + 6);
      const count = view.getUint16(offset + 8);
      for (let i = 0; i < count; i++) {
        if (view.getUint16(offset + 10 + i * 2) !== 0)
          add(first + i, first + i);
      }
      return;
    }
    case 10: {
      const first = view.getUint32(offset + 12);
      const count = view.getUint32(offset + 16);
      for (let i = 0; i < count; i++) {
        if (view.getUint16(offset + 20 + i * 2) !== 0)
          add(first + i, first + i);
      }
      return;
    }
    case 12:
    case 13: {
      const numGroups = view.getUint32(offset + 12);
      for (let i = 0; i < numGroups; i++) {
        const group = offset + 16 + i * 12;
        let start = view.getUint32(group);
        const end = Math.min(view.getUint32(group + 4), 0x10ffff);
        const glyph = view.getUint32(group + 8);
        if (glyph === 0) {
          // Format 13 maps the whole group to that glyph; format 12 only its start
          if (format === 13) continue;
          start++;
        }
        if (start <= end) add(start, end);
      }
      return;
    }
  }
}

function readFormat4(
  view: DataView,
  offset: number,
  add: (start: number, end: number) => void,
) {
  const segCount = view.getUint16(offset + 6) / 2;
  const endCodes = offset + 14;
  const startCodes = endCodes + segCount * 2 + 2;
  const idDeltas = startCodes + segCount * 2;
  const idRangeOffsets = idDeltas + segCount * 2;
  for (let i = 0; i < segCount; i++) {
    const start = view.getUint16(startCodes + i * 2);
    const end = view.getUint16(endCodes + i * 2);
    if (start === 0xffff) continue;
    const delta = view.getUint16(idDeltas + i * 2);
    const rangeOffsetAt = idRangeOffsets + i * 2;
    const rangeOffset = view.getUint16(rangeOffsetAt);
    for (let c = start; c <= end; c++) {
      let glyph: number;
      if (rangeOffset === 0) {
        glyph = (c + delta) & 0xffff;
      } else {
        glyph = view.getUint16(rangeOffsetAt + rangeOffset + (c - start) * 2);
        if (glyph !== 0) glyph = (glyph + delta) & 0xffff;
      }
      if (glyph !== 0) add(c, c);
    }
  }
}

function normalize(ranges: [number, number][]): CodePointRanges {
  ranges.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const [start, end] of ranges) {
    const last = merged.at(-1);
    if (last && last[1] + 1 >= start) {
      last[1] = Math.max(last[1], end);
    } else {
      merged.push([start, end]);
    }
  }
  return merged;
}

export function hasCodePoint(ranges: CodePointRanges, codePoint: number) {
  let low = 0;
  let high = ranges.length - 1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    const [start, end] = ranges[mid];
    if (codePoint < start) high = mid - 1;
    else if (codePoint > end) low = mid + 1;
    else return true;
  }
  return false;
}

/** Whether the font has a glyph for every character of `text` but spaces. */
export function coversText(ranges: CodePointRanges, text: string) {
  for (const char of text) {
    const codePoint = char.codePointAt(0) as number;
    if (/\s/u.test(char)) continue;
    if (!hasCodePoint(ranges, codePoint)) return false;
  }
  return true;
}

export function countCodePoints(ranges: CodePointRanges) {
  let count = 0;
  for (const [start, end] of ranges) count += end - start + 1;
  return count;
}
