/// <reference lib="webworker" />

import * as Comlink from 'comlink';

import { decompressBrotli } from './decompress-brotli';
import { type FontMetadata, readFontMetadata } from './metadata';
import { FontFileError, type FontFileErrorReason } from './sfnt';

export type FontMetadataResult =
  | { ok: true; metadata: FontMetadata }
  | { ok: false; reason: FontFileErrorReason; message: string };

// Comlink passes on only the message of a thrown error, not its reason
const api = {
  async read(bytes: Uint8Array): Promise<FontMetadataResult> {
    try {
      return {
        ok: true,
        metadata: await readFontMetadata(bytes, { decompressBrotli }),
      };
    } catch (error) {
      if (error instanceof FontFileError) {
        return { ok: false, reason: error.reason, message: error.message };
      }
      throw error;
    }
  },
};

export type FontMetadataWorker = typeof api;

Comlink.expose(api);
