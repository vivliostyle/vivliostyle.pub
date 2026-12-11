// @vitest-environment happy-dom
import 'fake-indexeddb/auto';

import type { Editor } from '@tiptap/core';
import * as encoding from 'lib0/encoding';
import { digest as sha256 } from 'lib0/hash/sha256';
import { openDB } from 'lib0/indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IndexeddbPersistence } from 'y-indexeddb';
import * as Y from 'yjs';

import type { ProjectId } from '../stores/proxies/project';
import {
  type EditorSyncContext,
  editorPersistenceKey,
  SAVE_DELAY,
  setupEditor,
} from './editor';
import type { SandboxFile } from './sandbox/file';

// Read-write transactions over the same stores run in the order they were
// made, so this one completes after every write queued before it.
async function settle(): Promise<void> {
  const db = await openDB(persistenceKey(), () => {});
  const transaction = db.transaction(['updates', 'custom'], 'readwrite');
  await new Promise((resolve) => {
    transaction.addEventListener('complete', resolve);
  });
  db.close();
}

let projectCount = 0;
let projectId: ProjectId;
let saved: string[];
let editor: Editor | undefined;

function persistenceKey(): string {
  return editorPersistenceKey(projectId, 'manuscript.md');
}

async function open(file: string, sync?: EditorSyncContext): Promise<Editor> {
  editor = await setupEditor({
    projectId,
    filename: 'manuscript.md',
    initialFile: { text: async () => file } as SandboxFile,
    sync,
    onSave: ({ markdown }) => {
      saved.push(markdown);
    },
    writeFile: () => {},
    mediaFileSizeLimit: () => Number.POSITIVE_INFINITY,
    onMediaRejected: () => {},
  });
  return editor;
}

async function close(): Promise<void> {
  editor?.destroy();
  editor = undefined;
  await settle();
}

async function waitForSave(): Promise<void> {
  await vi.advanceTimersByTimeAsync(SAVE_DELAY);
  // Then the save waits for the browser to be idle.
  await vi.runOnlyPendingTimersAsync();
  await settle();
}

function documentOf(editor: Editor): Y.Doc {
  return editor.extensionManager.extensions.find(
    (extension) => extension.name === 'collaboration',
  )?.options.document;
}

// What an earlier version of the app, or an earlier editor, left in
// IndexedDB.
async function storeInIndexedDB(
  update: (persistence: IndexeddbPersistence, doc: Y.Doc) => Promise<unknown>,
) {
  const doc = new Y.Doc();
  const persistence = new IndexeddbPersistence(persistenceKey(), doc);
  await persistence.whenSynced;
  await update(persistence, doc);
  await persistence.destroy();
  doc.destroy();
}

// A server that holds `remote` and answers the pull made on load; the live
// connection never comes up.
function serverWith(remote: Y.Doc): EditorSyncContext {
  return {
    api: {
      syncPush: async (
        _projectId: string,
        _filename: string,
        _update: Uint8Array,
        stateVector: Uint8Array,
      ) => Y.encodeStateAsUpdate(remote, stateVector),
      syncWebSocketUrl: () => 'ws://localhost',
    },
    auth: { getAccessToken: async () => null },
  } as unknown as EditorSyncContext;
}

function append(editor: Editor, text: string) {
  editor.commands.insertContentAt(editor.state.doc.content.size - 1, text);
}

const FILE = '# Title\n\nFirst paragraph.\n\nSecond paragraph.\n';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  projectId = `saving-test-${projectCount++}` as ProjectId;
  saved = [];
});

afterEach(async () => {
  await close();
  vi.useRealTimers();
});

describe('saving the document when it is opened', () => {
  it('does not save a document read from its file', async () => {
    await open(FILE);
    await waitForSave();
    expect(saved).toEqual([]);
  });

  it('does not save a document restored from IndexedDB without edits', async () => {
    await open(FILE);
    await close();
    await open(FILE);
    await waitForSave();
    expect(saved).toEqual([]);
  });

  it('saves the first edit after the document is opened', async () => {
    await open(FILE);
    await close();
    const reopened = await open(FILE);
    append(reopened, ' Added.');
    await waitForSave();
    expect(saved).toEqual([
      '# Title\n\nFirst paragraph.\n\nSecond paragraph. Added.\n',
    ]);
  });

  it('does not save again a document whose edits were saved', async () => {
    const opened = await open(FILE);
    opened.commands.deleteRange({ from: 1, to: 3 });
    append(opened, ' Added.');
    await waitForSave();
    expect(saved).toHaveLength(1);
    await close();
    await open(saved[0]);
    await waitForSave();
    expect(saved).toHaveLength(1);
  });

  it('saves edits that the tab was closed before saving', async () => {
    const opened = await open(FILE);
    append(opened, ' Added.');
    await close();
    await open(FILE);
    await waitForSave();
    expect(saved).toEqual([
      '# Title\n\nFirst paragraph.\n\nSecond paragraph. Added.\n',
    ]);
  });

  it('saves a deletion that the tab was closed before saving', async () => {
    const opened = await open(FILE);
    append(opened, ' Added.');
    await waitForSave();
    const { size } = opened.state.doc.content;
    opened.commands.deleteRange({ from: size - 8, to: size - 1 });
    await close();
    await open(saved[0]);
    await waitForSave();
    expect(saved).toEqual([
      '# Title\n\nFirst paragraph.\n\nSecond paragraph. Added.\n',
      FILE,
    ]);
  });

  it('saves changes that come from another client after the document is opened', async () => {
    const opened = await open(FILE);
    const doc = documentOf(opened);
    const remote = new Y.Doc();
    Y.applyUpdate(remote, Y.encodeStateAsUpdate(doc));
    remote.on('update', (update: Uint8Array) => {
      Y.applyUpdate(doc, update, 'remote');
    });
    const paragraph = remote.getXmlFragment('default').get(2) as Y.XmlElement;
    (paragraph.get(0) as Y.XmlText).insert(
      'Second paragraph.'.length,
      ' Remote.',
    );
    await waitForSave();
    expect(saved).toEqual([
      '# Title\n\nFirst paragraph.\n\nSecond paragraph. Remote.\n',
    ]);
  });

  it('saves the document over a file that differs from what was saved', async () => {
    await open(FILE);
    await close();
    await open('# Title\n\nChanged elsewhere.\n');
    await waitForSave();
    expect(saved).toEqual([FILE]);
  });

  it('saves changes that the server brings when the document is opened', async () => {
    const remote = new Y.Doc();
    Y.applyUpdate(remote, Y.encodeStateAsUpdate(documentOf(await open(FILE))));
    await close();
    const paragraph = remote.getXmlFragment('default').get(2) as Y.XmlElement;
    (paragraph.get(0) as Y.XmlText).insert(
      'Second paragraph.'.length,
      ' Remote.',
    );
    await open(FILE, serverWith(remote));
    await waitForSave();
    expect(saved).toEqual([
      '# Title\n\nFirst paragraph.\n\nSecond paragraph. Remote.\n',
    ]);
  });

  it('does not save a document that the server holds as it was saved', async () => {
    const remote = new Y.Doc();
    Y.applyUpdate(remote, Y.encodeStateAsUpdate(documentOf(await open(FILE))));
    await close();
    await open(FILE, serverWith(remote));
    await waitForSave();
    expect(saved).toEqual([]);
  });

  it('saves once a document restored without a record of saving', async () => {
    await open(FILE);
    await close();
    await storeInIndexedDB((persistence) => persistence.del('saved-state'));
    await open(FILE);
    await waitForSave();
    expect(saved).toEqual([FILE]);
    await close();
    await open(FILE);
    await waitForSave();
    expect(saved).toEqual([FILE]);
  });

  it('saves once a document restored with a record of an earlier format', async () => {
    await open(FILE);
    await close();
    // As the first format recorded the state the file was written from: a
    // hash of the file, then the snapshot.
    await storeInIndexedDB((persistence, doc) => {
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, 1);
      encoding.writeVarUint8Array(
        encoder,
        sha256(new TextEncoder().encode(FILE)),
      );
      encoding.writeVarUint8Array(encoder, Y.encodeSnapshot(Y.snapshot(doc)));
      return persistence.set(
        'saved-state',
        encoding.toUint8Array(encoder).buffer,
      );
    });
    await open(FILE);
    await waitForSave();
    expect(saved).toEqual([FILE]);
    await close();
    await open(FILE);
    await waitForSave();
    expect(saved).toEqual([FILE]);
  });

  it('does not save content read anew from the file', async () => {
    await storeInIndexedDB(async (_persistence, doc) => {
      doc.getXmlFragment('default').insert(0, [new Y.XmlElement('paragraph')]);
    });
    await open(FILE);
    await waitForSave();
    expect(saved).toEqual([]);
    await close();
    await open(FILE);
    await waitForSave();
    expect(saved).toEqual([]);
  });
});
