import { type CodePointRanges, readCmapCodePoints } from './cmap';
import { readScriptCoverage, type ScriptCoverage } from './coverage';
import { type FontName, readNameTable } from './names';
import {
  type DecompressBrotli,
  FontFileError,
  type FontFileFormat,
  readSfntTables,
  readTag,
} from './sfnt';

export type EmbeddingPermission =
  | 'installable'
  | 'restricted'
  | 'preview-and-print'
  | 'editable';

export interface FontEmbedding {
  permission: EmbeddingPermission;
  noSubsetting: boolean;
  bitmapOnly: boolean;
}

export interface FontAxis {
  tag: string;
  min: number;
  default: number;
  max: number;
  nameId: number;
}

export interface FontMetadata {
  format: FontFileFormat;
  outlines: 'truetype' | 'cff';
  fileSize: number;
  names: FontName[];
  weight?: number;
  width?: number;
  italic: boolean;
  embedding?: FontEmbedding;
  axes: FontAxis[];
  glyphCount?: number;
  codePoints: CodePointRanges;
  coverage: ScriptCoverage[];
}

const TABLES = ['name', 'OS/2', 'head', 'maxp', 'fvar', 'cmap'] as const;

function viewOf(table: Uint8Array) {
  return new DataView(table.buffer, table.byteOffset, table.byteLength);
}

function readEmbedding(fsType: number): FontEmbedding {
  // When a font sets several bits, the least restrictive one applies
  const permission: EmbeddingPermission =
    fsType & 0x8
      ? 'editable'
      : fsType & 0x4
        ? 'preview-and-print'
        : fsType & 0x2
          ? 'restricted'
          : 'installable';
  return {
    permission,
    noSubsetting: (fsType & 0x100) !== 0,
    bitmapOnly: (fsType & 0x200) !== 0,
  };
}

function readFixed(view: DataView, offset: number) {
  return view.getInt32(offset) / 0x10000;
}

function readAxes(fvar: Uint8Array): FontAxis[] {
  const view = viewOf(fvar);
  const axesOffset = view.getUint16(4);
  const axisCount = view.getUint16(8);
  const axisSize = view.getUint16(10);
  const axes: FontAxis[] = [];
  for (let i = 0; i < axisCount; i++) {
    const axis = axesOffset + i * axisSize;
    // Hidden axes are for the font's own use, not for a style sheet to set
    if (view.getUint16(axis + 16) & 0x1) continue;
    axes.push({
      tag: readTag(view, axis),
      min: readFixed(view, axis + 4),
      default: readFixed(view, axis + 8),
      max: readFixed(view, axis + 12),
      nameId: view.getUint16(axis + 18),
    });
  }
  return axes;
}

/**
 * Reads what the media pane shows of a font file: its names, style, axes,
 * coverage and permissions. Throws a `FontFileError` for a file it cannot use.
 */
export async function readFontMetadata(
  bytes: Uint8Array,
  options: { decompressBrotli?: DecompressBrotli } = {},
): Promise<FontMetadata> {
  const { format, outlines, tables } = await readSfntTables(bytes, {
    tags: TABLES,
    decompressBrotli: options.decompressBrotli,
  });
  try {
    const head = tables.get('head');
    if (!head || viewOf(head).getUint32(12) !== 0x5f0f3cf5) {
      throw new FontFileError('malformed', 'The font has no valid head table');
    }
    const name = tables.get('name');
    const os2 = tables.get('OS/2');
    const maxp = tables.get('maxp');
    const fvar = tables.get('fvar');
    const cmap = tables.get('cmap');
    const os2View = os2 && os2.byteLength >= 64 ? viewOf(os2) : undefined;
    const fsSelection = os2View?.getUint16(62) ?? 0;
    const macStyle = viewOf(head).getUint16(44);
    const codePoints = cmap ? readCmapCodePoints(cmap) : [];
    return {
      format,
      outlines,
      fileSize: bytes.byteLength,
      names: name ? readNameTable(name) : [],
      weight: os2View?.getUint16(4),
      width: os2View?.getUint16(6),
      italic: (fsSelection & 0x1) !== 0 || (macStyle & 0x2) !== 0,
      embedding: os2View && readEmbedding(os2View.getUint16(8)),
      axes: fvar ? readAxes(fvar) : [],
      glyphCount: maxp && viewOf(maxp).getUint16(4),
      codePoints,
      coverage: readScriptCoverage(codePoints),
    };
  } catch (error) {
    if (error instanceof FontFileError) throw error;
    throw new FontFileError(
      'malformed',
      error instanceof Error ? error.message : String(error),
    );
  }
}
