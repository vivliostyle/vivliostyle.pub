import { decompressBounded } from './bounded-stream';

export type FontFileFormat = 'ttf' | 'otf' | 'woff' | 'woff2';

export type FontFileErrorReason = 'collection' | 'not-a-font' | 'malformed';

export class FontFileError extends Error {
  constructor(
    readonly reason: FontFileErrorReason,
    message: string,
  ) {
    super(message);
    this.name = 'FontFileError';
  }
}

export type DecompressBrotli = (
  bytes: Uint8Array,
  decompressedSize: number,
) => Uint8Array | Promise<Uint8Array>;

export interface SfntTables {
  format: FontFileFormat;
  outlines: 'truetype' | 'cff';
  tables: Map<string, Uint8Array>;
}

// A font that claims more than this after decompression is more likely broken
// than real, and would have the tab allocate it before failing.
const MAX_DECOMPRESSED_SIZE = 256 * 1024 * 1024;

// biome-ignore format: nine tags a row keep the indices countable
const WOFF2_KNOWN_TAGS = [
  'cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'OS/2', 'post', 'cvt ',
  'fpgm', 'glyf', 'loca', 'prep', 'CFF ', 'VORG', 'EBDT', 'EBLC', 'gasp',
  'hdmx', 'kern', 'LTSH', 'PCLT', 'VDMX', 'vhea', 'vmtx', 'BASE', 'GDEF',
  'GPOS', 'GSUB', 'EBSC', 'JSTF', 'MATH', 'CBDT', 'CBLC', 'COLR', 'CPAL',
  'SVG ', 'sbix', 'acnt', 'avar', 'bdat', 'bloc', 'bsln', 'cvar', 'fdsc',
  'feat', 'fmtx', 'fvar', 'gvar', 'hsty', 'just', 'lcar', 'mort', 'morx',
  'opbd', 'prop', 'trak', 'Zapf', 'Silf', 'Glat', 'Gloc', 'Feat', 'Sill',
];

/**
 * Reads the tables named by `tags` out of a TrueType/OpenType font, a WOFF or
 * a WOFF2 file. A WOFF2 file needs `decompressBrotli`; the tables WOFF2
 * transforms (`glyf`, `loca`, `hmtx`) are never returned.
 */
export async function readSfntTables(
  bytes: Uint8Array,
  {
    tags,
    decompressBrotli,
  }: { tags: readonly string[]; decompressBrotli?: DecompressBrotli },
): Promise<SfntTables> {
  if (bytes.byteLength < 12) {
    throw new FontFileError('not-a-font', 'The file is too short');
  }
  const view = toView(bytes);
  const signature = readTag(view, 0);
  try {
    switch (signature) {
      case 'ttcf':
        throw collectionError();
      case 'wOFF':
        return await readWoff(bytes, view, tags);
      case 'wOF2':
        return await readWoff2(bytes, view, tags, decompressBrotli);
      default:
        if (!isSfntVersion(view.getUint32(0))) {
          throw new FontFileError('not-a-font', 'Unknown font signature');
        }
        return readSfnt(bytes, view, tags);
    }
  } catch (error) {
    if (error instanceof FontFileError) {
      throw error;
    }
    throw new FontFileError(
      'malformed',
      error instanceof Error ? error.message : String(error),
    );
  }
}

function collectionError() {
  return new FontFileError('collection', 'Font collections are not supported');
}

function toView(bytes: Uint8Array) {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

export function readTag(view: DataView, offset: number) {
  return String.fromCharCode(
    view.getUint8(offset),
    view.getUint8(offset + 1),
    view.getUint8(offset + 2),
    view.getUint8(offset + 3),
  );
}

const OTTO = 0x4f54544f;

function isSfntVersion(version: number) {
  // `true` is the version of Apple's TrueType fonts
  return version === 0x00010000 || version === OTTO || version === 0x74727565;
}

function outlinesOf(flavor: number): SfntTables['outlines'] {
  return flavor === OTTO ? 'cff' : 'truetype';
}

// Each table is read once, so a directory listing one table many times
// cannot make the reader inflate it over and over
function rejectDuplicate(tables: Map<string, Uint8Array>, tag: string) {
  if (tables.has(tag)) {
    throw new FontFileError('malformed', `The font has two ${tag} tables`);
  }
}

function slice(bytes: Uint8Array, offset: number, length: number) {
  if (offset + length > bytes.byteLength) {
    throw new FontFileError('malformed', 'A table runs past the end');
  }
  return bytes.subarray(offset, offset + length);
}

function readSfnt(
  bytes: Uint8Array,
  view: DataView,
  tags: readonly string[],
): SfntTables {
  const flavor = view.getUint32(0);
  const numTables = view.getUint16(4);
  const tables = new Map<string, Uint8Array>();
  for (let i = 0; i < numTables; i++) {
    const record = 12 + i * 16;
    const tag = readTag(view, record);
    if (!tags.includes(tag)) continue;
    rejectDuplicate(tables, tag);
    const offset = view.getUint32(record + 8);
    const length = view.getUint32(record + 12);
    tables.set(tag, slice(bytes, offset, length));
  }
  return {
    format: flavor === OTTO ? 'otf' : 'ttf',
    outlines: outlinesOf(flavor),
    tables,
  };
}

async function readWoff(
  bytes: Uint8Array,
  view: DataView,
  tags: readonly string[],
): Promise<SfntTables> {
  const flavor = view.getUint32(4);
  if (flavor === 0x74746366) {
    throw collectionError();
  }
  const numTables = view.getUint16(12);
  const tables = new Map<string, Uint8Array>();
  for (let i = 0; i < numTables; i++) {
    const entry = 44 + i * 20;
    const tag = readTag(view, entry);
    if (!tags.includes(tag)) continue;
    rejectDuplicate(tables, tag);
    const offset = view.getUint32(entry + 4);
    const compLength = view.getUint32(entry + 8);
    const origLength = view.getUint32(entry + 12);
    const data = slice(bytes, offset, compLength);
    tables.set(
      tag,
      compLength < origLength ? await inflate(data, origLength) : data,
    );
  }
  return { format: 'woff', outlines: outlinesOf(flavor), tables };
}

async function inflate(data: Uint8Array, expectedLength: number) {
  if (expectedLength > MAX_DECOMPRESSED_SIZE) {
    throw new FontFileError('malformed', 'A table is too large');
  }
  const inflated = await decompressBounded(data, 'deflate', expectedLength);
  if (inflated.byteLength !== expectedLength) {
    throw new FontFileError('malformed', 'A table inflates to a wrong size');
  }
  return inflated;
}

function readUIntBase128(view: DataView, cursor: { offset: number }) {
  let value = 0;
  for (let i = 0; i < 5; i++) {
    const byte = view.getUint8(cursor.offset++);
    if (i === 0 && byte === 0x80) {
      throw new FontFileError('malformed', 'UIntBase128 has a leading zero');
    }
    if (value & 0xfe000000) {
      throw new FontFileError('malformed', 'UIntBase128 overflows');
    }
    value = (value << 7) | (byte & 0x7f);
    if ((byte & 0x80) === 0) {
      return value >>> 0;
    }
  }
  throw new FontFileError('malformed', 'UIntBase128 is too long');
}

async function readWoff2(
  bytes: Uint8Array,
  view: DataView,
  tags: readonly string[],
  decompressBrotli: DecompressBrotli | undefined,
): Promise<SfntTables> {
  const flavor = view.getUint32(4);
  if (flavor === 0x74746366) {
    throw collectionError();
  }
  const numTables = view.getUint16(12);
  const totalCompressedSize = view.getUint32(20);
  const cursor = { offset: 48 };
  const entries: { tag: string; offset: number; length: number }[] = [];
  let streamLength = 0;
  for (let i = 0; i < numTables; i++) {
    const flags = view.getUint8(cursor.offset++);
    const tagIndex = flags & 0x3f;
    let tag: string;
    if (tagIndex === 0x3f) {
      tag = readTag(view, cursor.offset);
      cursor.offset += 4;
    } else {
      tag = WOFF2_KNOWN_TAGS[tagIndex];
    }
    const version = flags >> 6;
    const origLength = readUIntBase128(view, cursor);
    // For `glyf` and `loca`, version 3 is the null transform; for the rest, 0
    const transformed =
      tag === 'glyf' || tag === 'loca' ? version !== 3 : version !== 0;
    const length = transformed ? readUIntBase128(view, cursor) : origLength;
    entries.push({ tag: transformed ? '' : tag, offset: streamLength, length });
    streamLength += length;
  }
  if (streamLength > MAX_DECOMPRESSED_SIZE) {
    throw new FontFileError('malformed', 'The font is too large');
  }
  const wanted = entries.filter((entry) => tags.includes(entry.tag));
  const tables = new Map<string, Uint8Array>();
  if (wanted.length > 0) {
    if (!decompressBrotli) {
      throw new Error('WOFF2 needs a Brotli decompressor');
    }
    const stream = await decompressBrotli(
      slice(bytes, cursor.offset, totalCompressedSize),
      streamLength,
    );
    if (stream.byteLength !== streamLength) {
      throw new FontFileError('malformed', 'The font stream has a wrong size');
    }
    for (const entry of wanted) {
      rejectDuplicate(tables, entry.tag);
      tables.set(entry.tag, slice(stream, entry.offset, entry.length));
    }
  }
  return { format: 'woff2', outlines: outlinesOf(flavor), tables };
}
