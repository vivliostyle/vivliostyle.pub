import { brotliCompressSync, deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

import { decompressBounded } from './bounded-stream';

describe('decompressBounded', () => {
  const data = new Uint8Array(100_000).fill(1);

  it('unpacks data within the length it claims', async () => {
    expect(
      await decompressBounded(deflateSync(data), 'deflate', data.length),
    ).toEqual(data);
    expect(
      await decompressBounded(brotliCompressSync(data), 'brotli', data.length),
    ).toEqual(data);
  });

  it('gives up on data that unpacks to more than it claims', async () => {
    await expect(
      decompressBounded(deflateSync(data), 'deflate', 1000),
    ).rejects.toThrow(RangeError);
    await expect(
      decompressBounded(brotliCompressSync(data), 'brotli', 1000),
    ).rejects.toThrow(RangeError);
  });
});
