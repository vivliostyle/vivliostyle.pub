import { useLayoutEffect } from 'react';

import type { SandboxFile } from '../sandbox/file';
import { readFontFile } from './file/font-metadata';
import type { FontMetadata } from './file/metadata';
import { FontFileError } from './file/sfnt';

export interface LoadedFontAsset {
  metadata: FontMetadata | FontFileError;
  /** Null where the browser refuses the font, as for a broken one. */
  face: FontFace | null;
}

// By the file, so a font replaced under the same path is read again
const loaded = new WeakMap<SandboxFile, Promise<LoadedFontAsset>>();
const knownMetadata = new WeakMap<SandboxFile, FontMetadata>();
let serial = 0;

/** Keeps what was read of a font before it was saved, so it is not read again. */
export function rememberFontMetadata(
  file: SandboxFile,
  metadata: FontMetadata,
) {
  knownMetadata.set(file, metadata);
}

export function loadFontAsset(file: SandboxFile): Promise<LoadedFontAsset> {
  let promise = loaded.get(file);
  if (!promise) {
    promise = load(file);
    loaded.set(file, promise);
  }
  return promise;
}

async function load(file: SandboxFile): Promise<LoadedFontAsset> {
  let bytes: Uint8Array;
  try {
    bytes = await file.bytes;
  } catch (error) {
    return {
      metadata: new FontFileError('malformed', String(error)),
      face: null,
    };
  }
  // A family name of its own, so the sample never shows another font of the
  // same name, such as one installed on the device
  const face = new FontFace(
    `vsp-media-font-${++serial}`,
    bytes as Uint8Array<ArrayBuffer>,
  );
  const known = knownMetadata.get(file);
  const [metadata, loadedFace] = await Promise.all([
    (known ? Promise.resolve(known) : readFontFile(bytes)).catch(
      (error: unknown) =>
        error instanceof FontFileError
          ? error
          : new FontFileError('malformed', String(error)),
    ),
    face.load().catch(() => null),
  ]);
  return { metadata, face: loadedFace };
}

// Several screens can show the same face at once; the last to go takes it out
const documentFaceUsers = new Map<FontFace, number>();

/** Puts the face in the document while the component is mounted. */
export function useDocumentFontFace(face: FontFace | null) {
  useLayoutEffect(() => {
    if (!face) return;
    const users = documentFaceUsers.get(face) ?? 0;
    documentFaceUsers.set(face, users + 1);
    if (users === 0) {
      document.fonts.add(face);
    }
    return () => {
      const left = (documentFaceUsers.get(face) ?? 1) - 1;
      if (left > 0) {
        documentFaceUsers.set(face, left);
        return;
      }
      documentFaceUsers.delete(face);
      document.fonts.delete(face);
    };
  }, [face]);
}
