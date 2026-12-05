import * as decoding from 'lib0/decoding';
import * as encoding from 'lib0/encoding';
import { digest as sha256 } from 'lib0/hash/sha256';
import type { IndexeddbPersistence } from 'y-indexeddb';
import * as Y from 'yjs';

const SAVED_STATE_KEY = 'saved-state';
const FORMAT_VERSION = 1;

function digest(markdown: string): Uint8Array {
  return sha256(new TextEncoder().encode(markdown));
}

function equalBytes(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((byte, i) => byte === b[i]);
}

/**
 * Which state of the document the file was last written from, kept on this
 * device only: in the shared document it would reach other clients, and
 * recording it would change the document.
 */
export function createSavedState(
  persistence: IndexeddbPersistence,
  doc: Y.Doc,
) {
  return {
    /** Records that the file now holds `markdown`, written from the document as it is. */
    record(markdown: string) {
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, FORMAT_VERSION);
      encoding.writeVarUint8Array(encoder, digest(markdown));
      // The delete set is part of it: deleting text does not advance the
      // state vector.
      encoding.writeVarUint8Array(encoder, Y.encodeSnapshot(Y.snapshot(doc)));
      // Queued before anything is awaited, so that it goes ahead of closing
      // the database when the editor is destroyed.
      persistence
        .set(SAVED_STATE_KEY, encoding.toUint8Array(encoder).buffer)
        // A record that does not land only makes the next load save once.
        .catch(() => {});
    },
    /**
     * Whether the file holds `markdown` as last recorded, and the document is
     * still in the state it was written from.
     */
    async matches(markdown: string): Promise<boolean> {
      const saved = await persistence
        .get(SAVED_STATE_KEY)
        .catch(() => undefined);
      if (!(saved instanceof ArrayBuffer)) {
        return false;
      }
      try {
        const decoder = decoding.createDecoder(new Uint8Array(saved));
        if (decoding.readVarUint(decoder) !== FORMAT_VERSION) {
          return false;
        }
        return (
          equalBytes(decoding.readVarUint8Array(decoder), digest(markdown)) &&
          Y.equalSnapshots(
            Y.decodeSnapshot(decoding.readVarUint8Array(decoder)),
            Y.snapshot(doc),
          )
        );
      } catch {
        return false;
      }
    },
  };
}
