import { brotliCompressSync, deflateSync } from 'node:zlib';

// Builds fonts table by table, so the tests need no font files of others

type Tables = Record<string, Uint8Array>;

class Writer {
  bytes: number[] = [];
  u8(value: number) {
    this.bytes.push(value & 0xff);
    return this;
  }
  u16(value: number) {
    return this.u8(value >> 8).u8(value);
  }
  u32(value: number) {
    return this.u16(value >>> 16).u16(value & 0xffff);
  }
  fixed(value: number) {
    return this.u32(Math.round(value * 0x10000) >>> 0);
  }
  tag(tag: string) {
    for (const char of tag) this.u8(char.charCodeAt(0));
    return this;
  }
  raw(bytes: ArrayLike<number>) {
    for (let i = 0; i < bytes.length; i++) this.u8(bytes[i]);
    return this;
  }
  pad() {
    while (this.bytes.length % 4) this.u8(0);
    return this;
  }
  get length() {
    return this.bytes.length;
  }
  done() {
    return Uint8Array.from(this.bytes);
  }
}

function utf16be(text: string) {
  const bytes: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const unit = text.charCodeAt(i);
    bytes.push(unit >> 8, unit & 0xff);
  }
  return bytes;
}

export const TRUETYPE = 0x00010000;
export const CFF = 0x4f54544f;

export function buildSfnt(tables: Tables, flavor = TRUETYPE) {
  const tags = Object.keys(tables).sort();
  const header = new Writer().u32(flavor).u16(tags.length).u16(0).u16(0).u16(0);
  const offset = 12 + tags.length * 16;
  const body = new Writer();
  for (const tag of tags) {
    header
      .tag(tag)
      .u32(0)
      .u32(offset + body.length)
      .u32(tables[tag].length);
    body.raw(tables[tag]).pad();
  }
  return Uint8Array.from([...header.bytes, ...body.bytes]);
}

export function buildWoff(tables: Tables, flavor = TRUETYPE) {
  const tags = Object.keys(tables).sort();
  const directoryEnd = 44 + tags.length * 20;
  const directory = new Writer();
  const body = new Writer();
  for (const tag of tags) {
    const original = tables[tag];
    const deflated = deflateSync(original);
    const stored = deflated.length < original.length ? deflated : original;
    directory
      .tag(tag)
      .u32(directoryEnd + body.length)
      .u32(stored.length)
      .u32(original.length)
      .u32(0);
    body.raw(stored).pad();
  }
  const length = directoryEnd + body.length;
  const totalSfntSize = tags.reduce(
    (size, tag) => size + Math.ceil(tables[tag].length / 4) * 4,
    12 + tags.length * 16,
  );
  const header = new Writer()
    .tag('wOFF')
    .u32(flavor)
    .u32(length)
    .u16(tags.length)
    .u16(0)
    .u32(totalSfntSize)
    .u16(1)
    .u16(0)
    .u32(0)
    .u32(0)
    .u32(0)
    .u32(0)
    .u32(0);
  return Uint8Array.from([...header.bytes, ...directory.bytes, ...body.bytes]);
}

const WOFF2_TAG_INDEX: Record<string, number> = {
  cmap: 0,
  head: 1,
  hmtx: 3,
  maxp: 4,
  name: 5,
  'OS/2': 6,
  glyf: 10,
  loca: 11,
  fvar: 47,
};

function base128(value: number) {
  const bytes: number[] = [];
  do {
    bytes.unshift(value & 0x7f);
    value >>>= 7;
  } while (value > 0);
  return bytes.map((byte, i) => (i < bytes.length - 1 ? byte | 0x80 : byte));
}

/**
 * Tables listed in `transformed` are written as if WOFF2 had transformed
 * them, with their bytes standing for the transformed data.
 */
export function buildWoff2(
  tables: Tables,
  { flavor = TRUETYPE, transformed = [] as string[] } = {},
) {
  const tags = Object.keys(tables);
  const directory = new Writer();
  const stream: number[] = [];
  for (const tag of tags) {
    const index = WOFF2_TAG_INDEX[tag] ?? 0x3f;
    const isGlyfOrLoca = tag === 'glyf' || tag === 'loca';
    const isTransformed = transformed.includes(tag);
    const version = isGlyfOrLoca
      ? isTransformed
        ? 0
        : 3
      : isTransformed
        ? 1
        : 0;
    directory.u8(index | (version << 6));
    if (index === 0x3f) directory.tag(tag);
    const data = tables[tag];
    // A transformed table claims to be larger once restored
    directory.raw(base128(isTransformed ? data.length + 100 : data.length));
    if (isTransformed) directory.raw(base128(data.length));
    stream.push(...data);
  }
  const compressed = brotliCompressSync(Uint8Array.from(stream));
  const body = new Writer().raw(compressed).pad();
  const length = 48 + directory.length + body.length;
  const header = new Writer()
    .tag('wOF2')
    .u32(flavor)
    .u32(length)
    .u16(tags.length)
    .u16(0)
    .u32(0)
    .u32(compressed.length)
    .u16(1)
    .u16(0)
    .u32(0)
    .u32(0)
    .u32(0)
    .u32(0)
    .u32(0);
  return Uint8Array.from([...header.bytes, ...directory.bytes, ...body.bytes]);
}

export interface NameRecord {
  platformId: number;
  encodingId: number;
  languageId: number;
  id: number;
  value: string;
}

export function nameTable(records: NameRecord[], languageTags: string[] = []) {
  const storage = new Writer();
  const entries = records.map((record) => {
    const bytes =
      record.platformId === 1
        ? [...record.value].map((char) => char.charCodeAt(0))
        : utf16be(record.value);
    const offset = storage.length;
    storage.raw(bytes);
    return { ...record, offset, length: bytes.length };
  });
  const tags = languageTags.map((tag) => {
    const bytes = utf16be(tag);
    const offset = storage.length;
    storage.raw(bytes);
    return { offset, length: bytes.length };
  });
  const format = tags.length > 0 ? 1 : 0;
  const headerLength =
    6 + entries.length * 12 + (format === 1 ? 2 + tags.length * 4 : 0);
  const table = new Writer().u16(format).u16(entries.length).u16(headerLength);
  for (const entry of entries) {
    table
      .u16(entry.platformId)
      .u16(entry.encodingId)
      .u16(entry.languageId)
      .u16(entry.id)
      .u16(entry.length)
      .u16(entry.offset);
  }
  if (format === 1) {
    table.u16(tags.length);
    for (const tag of tags) table.u16(tag.length).u16(tag.offset);
  }
  return Uint8Array.from([...table.bytes, ...storage.bytes]);
}

/** Windows, Unicode BMP, US English */
export function windowsNames(
  names: Record<number, string>,
  languageId = 0x409,
) {
  return Object.entries(names).map(([id, value]) => ({
    platformId: 3,
    encodingId: 1,
    languageId,
    id: Number(id),
    value,
  }));
}

export function os2Table({
  weight = 400,
  width = 5,
  fsType = 0,
  fsSelection = 0x40,
} = {}) {
  const table = new Writer().u16(4).u16(500).u16(weight).u16(width).u16(fsType);
  while (table.length < 62) table.u8(0);
  table.u16(fsSelection);
  while (table.length < 96) table.u8(0);
  return table.done();
}

export function headTable({ macStyle = 0 } = {}) {
  const table = new Writer().u16(1).u16(0).fixed(1).u32(0).u32(0x5f0f3cf5);
  while (table.length < 44) table.u8(0);
  table.u16(macStyle);
  while (table.length < 54) table.u8(0);
  return table.done();
}

export function maxpTable(numGlyphs: number) {
  return new Writer().u32(0x00005000).u16(numGlyphs).done();
}

export interface AxisRecord {
  tag: string;
  min: number;
  default: number;
  max: number;
  hidden?: boolean;
  nameId: number;
}

export function fvarTable(axes: AxisRecord[]) {
  const table = new Writer()
    .u16(1)
    .u16(0)
    .u16(16)
    .u16(2)
    .u16(axes.length)
    .u16(20)
    .u16(0)
    .u16(4 + axes.length * 4);
  for (const axis of axes) {
    table
      .tag(axis.tag)
      .fixed(axis.min)
      .fixed(axis.default)
      .fixed(axis.max)
      .u16(axis.hidden ? 1 : 0)
      .u16(axis.nameId);
  }
  return table.done();
}

export function cmapTable(
  subtables: { platformId: number; encodingId: number; data: Uint8Array }[],
) {
  const header = new Writer().u16(0).u16(subtables.length);
  const body = new Writer();
  const start = 4 + subtables.length * 8;
  for (const subtable of subtables) {
    header
      .u16(subtable.platformId)
      .u16(subtable.encodingId)
      .u32(start + body.length);
    body.raw(subtable.data).pad();
  }
  return Uint8Array.from([...header.bytes, ...body.bytes]);
}

/**
 * Runs whose glyphs follow their code points are written with `idDelta`, the
 * rest through `idRangeOffset`, so both ways of format 4 are covered.
 */
export function cmapFormat4(map: Map<number, number>) {
  const codes = [...map.keys()].sort((a, b) => a - b);
  const runs: number[][] = [];
  for (const code of codes) {
    const run = runs.at(-1);
    if (run && run.at(-1) === code - 1) run.push(code);
    else runs.push([code]);
  }
  const segments = runs.map((run) => {
    const delta = (map.get(run[0]) as number) - run[0];
    const followsCodes = run.every((code) => map.get(code) === code + delta);
    return { run, delta: followsCodes ? delta : 0, useArray: !followsCodes };
  });
  const segCount = segments.length + 1;
  const glyphArray: number[] = [];
  const rangeOffsets = segments.map((segment, i) => {
    if (!segment.useArray) return 0;
    const offset = (segCount - i + glyphArray.length) * 2;
    for (const code of segment.run) glyphArray.push(map.get(code) as number);
    return offset;
  });
  const table = new Writer();
  const length = 16 + segCount * 8 + glyphArray.length * 2;
  table
    .u16(4)
    .u16(length)
    .u16(0)
    .u16(segCount * 2)
    .u16(0)
    .u16(0)
    .u16(0);
  for (const { run } of segments) table.u16(run.at(-1) as number);
  table.u16(0xffff).u16(0);
  for (const { run } of segments) table.u16(run[0]);
  table.u16(0xffff);
  for (const { delta } of segments) table.u16(delta & 0xffff);
  table.u16(1);
  for (const offset of rangeOffsets) table.u16(offset);
  table.u16(0);
  for (const glyph of glyphArray) table.u16(glyph);
  return table.done();
}

export function cmapFormat12(groups: [number, number, number][]) {
  const table = new Writer()
    .u16(12)
    .u16(0)
    .u32(16 + groups.length * 12)
    .u32(0)
    .u32(groups.length);
  for (const [start, end, glyph] of groups)
    table.u32(start).u32(end).u32(glyph);
  return table.done();
}

/** A font that maps `text`'s characters, one glyph each. */
export function fontTables(
  text: string,
  names: Record<number, string> = { 1: 'Test Sans', 2: 'Regular' },
): Tables {
  const map = new Map<number, number>();
  for (const char of text) {
    const codePoint = char.codePointAt(0) as number;
    if (!map.has(codePoint)) map.set(codePoint, map.size + 1);
  }
  return {
    head: headTable(),
    maxp: maxpTable(map.size + 1),
    'OS/2': os2Table(),
    name: nameTable(windowsNames(names)),
    cmap: cmapTable([{ platformId: 3, encodingId: 1, data: cmapFormat4(map) }]),
  };
}
