// @vitest-environment happy-dom
import 'fake-indexeddb/auto';

import type { Editor } from '@tiptap/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';

import type { ProjectId } from '../stores/proxies/project';
import { setupEditor } from './editor';
import type { SandboxFile } from './sandbox/file';

const SAVE_DELAY = 1000;

// IndexedDB and hashing settle on real time; only the save's debounce is
// faked.
function settle(ms = 50): Promise<void> {
  const end = Date.now() + ms;
  return new Promise((resolve) => {
    const tick = () => (Date.now() >= end ? resolve() : setImmediate(tick));
    tick();
  });
}

let projectCount = 0;
let projectId: ProjectId;
let saved: string[];
let editor: Editor | undefined;

async function open(file: string): Promise<Editor> {
  editor = await setupEditor({
    projectId,
    filename: 'manuscript.md',
    initialFile: { text: async () => file } as SandboxFile,
    onSave: ({ markdown }) => {
      saved.push(markdown);
    },
    writeFile: () => {},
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
  await settle();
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
    const doc: Y.Doc = opened.extensionManager.extensions.find(
      (extension) => extension.name === 'collaboration',
    )?.options.document;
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
});
