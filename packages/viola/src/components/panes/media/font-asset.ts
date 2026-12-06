import { useLayoutEffect } from 'react';

import type { FontMetadata } from '../../../libs/fonts/file/metadata';
import { readFontFile } from '../../../libs/fonts/file/read-font-file';
import { FontFileError } from '../../../libs/fonts/file/sfnt';
import type { SandboxFile } from '../../../libs/sandbox/file';

export interface LoadedFontAsset {
  metadata: FontMetadata | FontFileError;
  /** Null where the browser refuses the font, as for a broken one. */
  face: FontFace | null;
}

// By the file, so a font replaced under the same path is read again
const loaded = new WeakMap<SandboxFile, Promise<LoadedFontAsset>>();
let serial = 0;

export function loadFontAsset(file: SandboxFile): Promise<LoadedFontAsset> {
  let promise = loaded.get(file);
  if (!promise) {
    promise = load(file);
    loaded.set(file, promise);
  }
  return promise;
}

async function load(file: SandboxFile): Promise<LoadedFontAsset> {
  const bytes = await file.bytes;
  // A family name of its own, so the sample never shows another font of the
  // same name, such as one installed on the device
  const face = new FontFace(
    `vsp-media-font-${++serial}`,
    bytes as Uint8Array<ArrayBuffer>,
  );
  const [metadata, loadedFace] = await Promise.all([
    readFontFile(bytes).catch((error: unknown) =>
      error instanceof FontFileError
        ? error
        : new FontFileError('malformed', String(error)),
    ),
    face.load().catch(() => null),
  ]);
  return { metadata, face: loadedFace };
}

/** Puts the face in the document while the component is mounted. */
export function useDocumentFontFace(face: FontFace | null) {
  useLayoutEffect(() => {
    if (!face) return;
    document.fonts.add(face);
    return () => {
      document.fonts.delete(face);
    };
  }, [face]);
}
