import * as Comlink from 'comlink';

import type { FontMetadataWorker } from './font-metadata-worker';
import type { FontMetadata } from './metadata';
import { FontFileError } from './sfnt';

let worker: Comlink.Remote<FontMetadataWorker> | null = null;

/**
 * Reads a font in a worker: a WOFF2 file of CJK fonts unpacks to tens of
 * megabytes, which a decoder in JavaScript takes long enough on to freeze the
 * pane.
 */
export async function readFontFile(bytes: Uint8Array): Promise<FontMetadata> {
  worker ??= Comlink.wrap<FontMetadataWorker>(
    new Worker(new URL('./font-metadata-worker.ts', import.meta.url), {
      type: 'module',
      name: '@v:viola:font-metadata',
    }),
  );
  const result = await worker.read(bytes);
  if (!result.ok) {
    throw new FontFileError(result.reason, result.message);
  }
  return result.metadata;
}
