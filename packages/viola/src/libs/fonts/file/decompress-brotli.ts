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
    const stream = new Blob([bytes as Uint8Array<ArrayBuffer>])
      .stream()
      .pipeThrough(new DecompressionStream('brotli' as CompressionFormat));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  library ??= import('brotli/decompress');
  const { decompress } = await library;
  return decompress(bytes, decompressedSize);
}
