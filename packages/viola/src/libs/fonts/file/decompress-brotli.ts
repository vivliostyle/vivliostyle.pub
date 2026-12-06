import { decompressBounded } from './bounded-stream';

let library: Promise<typeof import('brotli/decompress')> | undefined;

function supportsNativeBrotli() {
  try {
    new DecompressionStream('brotli' as CompressionFormat);
    return true;
  } catch {
    return false;
  }
}

/**
 * Decompresses with the browser where it can (not Chromium yet), and with a
 * Brotli decoder in JavaScript, loaded at the first WOFF2 file, elsewhere.
 */
export async function decompressBrotli(
  bytes: Uint8Array,
  decompressedSize: number,
): Promise<Uint8Array> {
  if (supportsNativeBrotli()) {
    return decompressBounded(bytes, 'brotli', decompressedSize);
  }
  // Bounded too: the decoder throws once its output fills `decompressedSize`
  library ??= import('brotli/decompress');
  const { decompress } = await library;
  return decompress(bytes, decompressedSize);
}
