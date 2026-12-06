import { decompress } from 'brotli/decompress';
import { describe, expect, it } from 'vitest';

import {
  buildSfnt,
  buildWoff,
  buildWoff2,
  CFF,
  cmapFormat4,
  cmapFormat12,
  cmapTable,
  fontTables,
  fvarTable,
  headTable,
  maxpTable,
  nameTable,
  os2Table,
  windowsNames,
} from '../testdata/font-files';
import { coversText } from './cmap';
import { readFontMetadata } from './metadata';
import { NAME_ID, resolveName } from './names';
import { FontFileError } from './sfnt';

const decompressBrotli = (bytes: Uint8Array, size: number) =>
  decompress(bytes, size);

async function rejection(promise: Promise<unknown>) {
  const error = await promise.then(
    () => undefined,
    (error: unknown) => error,
  );
  expect(error).toBeInstanceOf(FontFileError);
  return error as FontFileError;
}

describe('readFontMetadata', () => {
  const tables: Record<string, Uint8Array> = {
    ...fontTables('Hello'),
    name: nameTable([
      ...windowsNames({
        [NAME_ID.copyright]: 'Copyright 2026 The Test Project Authors',
        [NAME_ID.family]: 'Test Sans Light',
        [NAME_ID.subfamily]: 'Italic',
        [NAME_ID.fullName]: 'Test Sans Light Italic',
        [NAME_ID.version]: 'Version 1.002',
        [NAME_ID.postScriptName]: 'TestSans-LightItalic',
        [NAME_ID.license]: 'SIL Open Font License 1.1',
        [NAME_ID.licenseUrl]: 'https://openfontlicense.org',
        [NAME_ID.typographicFamily]: 'Test Sans',
        [NAME_ID.typographicSubfamily]: 'Light Italic',
        256: 'Weight',
      }),
      ...windowsNames({ [NAME_ID.typographicFamily]: 'テスト角ゴ' }, 0x411),
    ]),
    'OS/2': os2Table({ weight: 300, fsType: 0x0104, fsSelection: 0x1 }),
    fvar: fvarTable([
      { tag: 'wght', min: 100, default: 300, max: 900, nameId: 256 },
      { tag: 'XHGT', min: 0, default: 0, max: 1, hidden: true, nameId: 257 },
    ]),
  };

  it('reads the names, style, axes and permissions of a TrueType font', async () => {
    const bytes = buildSfnt(tables);
    const metadata = await readFontMetadata(bytes);
    const name = (id: number, languages?: string[]) =>
      resolveName(metadata.names, id, languages);

    expect(metadata).toMatchObject({
      format: 'ttf',
      outlines: 'truetype',
      fileSize: bytes.byteLength,
      weight: 300,
      width: 5,
      italic: true,
      glyphCount: 5,
      embedding: {
        permission: 'preview-and-print',
        noSubsetting: true,
        bitmapOnly: false,
      },
      axes: [{ tag: 'wght', min: 100, default: 300, max: 900, nameId: 256 }],
    });
    expect(name(NAME_ID.typographicFamily)).toBe('Test Sans');
    expect(name(NAME_ID.typographicFamily, ['ja'])).toBe('テスト角ゴ');
    expect(name(NAME_ID.typographicSubfamily, ['ja'])).toBe('Light Italic');
    expect(name(NAME_ID.postScriptName)).toBe('TestSans-LightItalic');
    expect(name(NAME_ID.license)).toBe('SIL Open Font License 1.1');
    expect(name(256)).toBe('Weight');
  });

  it('reads the same from WOFF and WOFF2', async () => {
    const sfnt = await readFontMetadata(buildSfnt(tables));
    const strip = ({ format, fileSize, ...rest }: typeof sfnt) => rest;

    const woff = await readFontMetadata(buildWoff(tables));
    expect(woff.format).toBe('woff');
    expect(strip(woff)).toEqual(strip(sfnt));

    const woff2 = await readFontMetadata(buildWoff2(tables), {
      decompressBrotli,
    });
    expect(woff2.format).toBe('woff2');
    expect(strip(woff2)).toEqual(strip(sfnt));
  });

  it('skips the tables WOFF2 transforms', async () => {
    const bytes = buildWoff2(
      {
        glyf: new Uint8Array(40).fill(7),
        loca: new Uint8Array(12).fill(9),
        ...tables,
        hmtx: new Uint8Array(8),
      },
      { transformed: ['glyf', 'loca', 'hmtx'] },
    );
    const metadata = await readFontMetadata(bytes, { decompressBrotli });
    expect(resolveName(metadata.names, NAME_ID.fullName)).toBe(
      'Test Sans Light Italic',
    );
    expect(metadata.glyphCount).toBe(5);
  });

  it('tells CFF outlines from TrueType ones', async () => {
    const metadata = await readFontMetadata(buildSfnt(tables, CFF));
    expect(metadata).toMatchObject({ format: 'otf', outlines: 'cff' });
    const woff2 = await readFontMetadata(buildWoff2(tables, { flavor: CFF }), {
      decompressBrotli,
    });
    expect(woff2).toMatchObject({ format: 'woff2', outlines: 'cff' });
  });

  it('reads language tags of a version 1 name table', async () => {
    const metadata = await readFontMetadata(
      buildSfnt({
        ...tables,
        name: nameTable(
          [
            ...windowsNames({ [NAME_ID.family]: 'Test Sans' }),
            ...windowsNames({ [NAME_ID.family]: 'Test Serif' }, 0x8000),
          ],
          ['de-CH'],
        ),
      }),
    );
    expect(metadata.names).toContainEqual({
      id: NAME_ID.family,
      language: 'de-CH',
      value: 'Test Serif',
    });
  });

  it('prefers Windows names to Macintosh ones', async () => {
    const metadata = await readFontMetadata(
      buildSfnt({
        ...tables,
        name: nameTable([
          {
            platformId: 1,
            encodingId: 0,
            languageId: 0,
            id: NAME_ID.family,
            value: 'Old Name',
          },
          ...windowsNames({ [NAME_ID.family]: 'New Name' }),
        ]),
      }),
    );
    expect(resolveName(metadata.names, NAME_ID.family)).toBe('New Name');
  });

  it('reads the embedding permission bits', async () => {
    const permissionOf = async (fsType: number) =>
      (
        await readFontMetadata(
          buildSfnt({ ...tables, 'OS/2': os2Table({ fsType }) }),
        )
      ).embedding?.permission;
    expect(await permissionOf(0)).toBe('installable');
    expect(await permissionOf(0x2)).toBe('restricted');
    expect(await permissionOf(0x4)).toBe('preview-and-print');
    expect(await permissionOf(0x8)).toBe('editable');
    expect(await permissionOf(0x2 | 0x8)).toBe('editable');
  });

  it('reads the code points of a format 4 subtable both ways', async () => {
    const map = new Map([
      [0x41, 10],
      [0x42, 11],
      [0x43, 12],
      [0x3042, 40],
      [0x3044, 0],
      [0x3046, 41],
      [0x3047, 3],
    ]);
    const metadata = await readFontMetadata(
      buildSfnt({
        ...tables,
        cmap: cmapTable([
          { platformId: 3, encodingId: 1, data: cmapFormat4(map) },
        ]),
      }),
    );
    expect(metadata.codePoints).toEqual([
      [0x41, 0x43],
      [0x3042, 0x3042],
      [0x3046, 0x3047],
    ]);
  });

  it('prefers a full-repertoire subtable', async () => {
    const metadata = await readFontMetadata(
      buildSfnt({
        ...tables,
        cmap: cmapTable([
          {
            platformId: 3,
            encodingId: 1,
            data: cmapFormat4(new Map([[0x41, 1]])),
          },
          {
            platformId: 3,
            encodingId: 10,
            data: cmapFormat12([
              [0x20, 0x7e, 0],
              [0x1f600, 0x1f64f, 100],
            ]),
          },
        ]),
      }),
    );
    expect(metadata.codePoints).toEqual([
      [0x21, 0x7e],
      [0x1f600, 0x1f64f],
    ]);
    expect(coversText(metadata.codePoints, 'Hello, world 😀')).toBe(true);
    expect(coversText(metadata.codePoints, 'こんにちは')).toBe(false);
  });

  it('counts the characters of each group of scripts', async () => {
    const metadata = await readFontMetadata(
      buildSfnt({
        ...tables,
        cmap: cmapTable([
          {
            platformId: 3,
            encodingId: 10,
            data: cmapFormat12([
              [0x20, 0x7e, 1],
              [0x3041, 0x3096, 200],
              [0x30a1, 0x30fa, 300],
              [0x4e00, 0x4e09, 400],
            ]),
          },
        ]),
      }),
    );
    const coverage = Object.fromEntries(
      metadata.coverage.map(({ id, covered, total }) => [id, covered / total]),
    );
    expect(Object.keys(coverage)).toEqual(['basic-latin', 'kana', 'kanji']);
    expect(coverage['basic-latin']).toBe(1);
    expect(coverage.kana).toBeGreaterThan(0.9);
    expect(coverage.kanji).toBeLessThan(0.01);
  });

  it('refuses font collections', async () => {
    const collection = new Uint8Array(32);
    collection.set([0x74, 0x74, 0x63, 0x66, 0, 1, 0, 0]);
    expect((await rejection(readFontMetadata(collection))).reason).toBe(
      'collection',
    );

    const woff2Collection = buildWoff2(tables, { flavor: 0x74746366 });
    expect(
      (await rejection(readFontMetadata(woff2Collection, { decompressBrotli })))
        .reason,
    ).toBe('collection');
  });

  it('refuses what is not a font', async () => {
    const png = Uint8Array.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0,
    ]);
    expect((await rejection(readFontMetadata(png))).reason).toBe('not-a-font');
    expect((await rejection(readFontMetadata(new Uint8Array(4)))).reason).toBe(
      'not-a-font',
    );
  });

  it('refuses a font cut short', async () => {
    const bytes = buildSfnt(tables);
    expect(
      (await rejection(readFontMetadata(bytes.subarray(0, 120)))).reason,
    ).toBe('malformed');
    const { head: _, ...withoutHead } = tables;
    expect(
      (await rejection(readFontMetadata(buildSfnt(withoutHead)))).reason,
    ).toBe('malformed');
  });

  it('refuses a font listing a table twice', async () => {
    const bytes = buildSfnt({
      head: headTable(),
      maxp: maxpTable(1),
      nam2: nameTable(windowsNames({ [NAME_ID.family]: 'A' })),
      name: nameTable(windowsNames({ [NAME_ID.family]: 'B' })),
    });
    const at = Buffer.from(bytes).indexOf('nam2');
    bytes.set([0x6e, 0x61, 0x6d, 0x65], at);
    expect((await rejection(readFontMetadata(bytes))).reason).toBe('malformed');
  });

  it('refuses a WOFF table that inflates to more than it claims', async () => {
    const bytes = buildWoff(tables);
    const view = new DataView(bytes.buffer);
    const nameEntry = Buffer.from(bytes).indexOf('name');
    view.setUint32(nameEntry + 12, view.getUint32(nameEntry + 12) - 10);
    expect((await rejection(readFontMetadata(bytes))).reason).toBe('malformed');
  });

  it('reads a font without the optional tables', async () => {
    const metadata = await readFontMetadata(
      buildSfnt({ head: headTable(), maxp: maxpTable(1) }),
    );
    expect(metadata).toMatchObject({
      names: [],
      axes: [],
      codePoints: [],
      coverage: [],
      italic: false,
      glyphCount: 1,
    });
    expect(metadata.embedding).toBeUndefined();
  });
});
