/**
 * Decompresses `bytes` with `format`, giving up as soon as the output passes
 * `expectedLength`: a font only claims how large its data unpacks to, and a
 * crafted one could unpack to far more than it claims.
 */
export async function decompressBounded(
  bytes: Uint8Array,
  format: string,
  expectedLength: number,
): Promise<Uint8Array> {
  const reader = new Blob([bytes as Uint8Array<ArrayBuffer>])
    .stream()
    .pipeThrough(new DecompressionStream(format as CompressionFormat))
    .getReader();
  const output = new Uint8Array(expectedLength);
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (length + value.byteLength > expectedLength) {
      await reader.cancel();
      throw new RangeError('The data unpacks to more than it claims');
    }
    output.set(value, length);
    length += value.byteLength;
  }
  return output.subarray(0, length);
}
