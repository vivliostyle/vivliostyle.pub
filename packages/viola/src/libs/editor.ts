import {
  Editor,
  type Extensions,
  getTextSerializersFromSchema,
} from '@tiptap/core';
import { Collaboration } from '@tiptap/extension-collaboration';
import { Placeholder } from '@tiptap/extensions';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { dirname, relative } from 'pathe';
import { IndexeddbPersistence } from 'y-indexeddb';
import * as Y from 'yjs';

import type { SyncProvider } from '@v/sync-client';
import {
  CodeHighlighting,
  currentNotations,
  type DocumentRecord,
  getMarkdown,
  MarkdownWriteError,
  MathTypesetting,
  PubExtensions,
  parseMarkdown,
  setMarkdownBaseline,
} from '@v/tiptap-extensions';
import type { ProjectId } from '../stores/proxies/project';
import { debounce } from './debounce';
import { workerHighlighter } from './editor/code-highlight';
import { createSandboxImageSaver } from './editor/image-saver';
import { insertExistingAsset } from './editor/insert-asset';
import { insertImageFiles } from './editor/insert-image';
import { temmlTypesetter } from './editor/math-typesetter';
import { createEditorMenuExtensions } from './editor/menu/extensions';
import { createSavedState } from './editor/saved-state';
import { YUndoCursorFix } from './editor/y-undo-cursor-fix';
import { type EditorSyncContext, startEditorSync } from './editor-sync';
import { whenIdle } from './idle';
import type { OversizedMediaFile } from './media';
import type { SandboxFile } from './sandbox/file';

export type { EditorSyncContext } from './editor-sync';

// Shared with the document, outside it: the definitions its content was read
// with and the frontmatter.
const MARKDOWN_META = 'markdown';
const NOTATIONS_KEY = 'notations';
const FRONTMATTER_KEY = 'frontmatter';

export const SAVE_DELAY = 1000;

export function editorPersistenceKey(
  projectId: ProjectId,
  filename: string,
): string {
  return `viola:editor:${projectId}:${filename}`;
}

/**
 * The first line of the document's text, as `getText({ blockSeparator: '\n' })`
 * gives it, that is not blank.
 */
export function getEditorSummary(editor: Editor): string {
  const { doc } = editor.state;
  const range = { from: 0, to: doc.content.size };
  const serializers = getTextSerializersFromSchema(editor.schema);
  let line = '';
  // True once `line` holds a whole line that is not blank.
  const append = (text: string): boolean => {
    const [first, ...rest] = text.split('\n');
    line += first;
    for (const next of rest) {
      if (line.trim()) {
        return true;
      }
      line = next;
    }
    return false;
  };
  // Walks the nodes as getText does, but stops at that line instead of
  // building the text of the whole document on every save.
  const visit = (
    node: ProseMirrorNode,
    pos: number,
    parent: ProseMirrorNode,
    index: number,
  ): boolean => {
    if (node.isBlock && pos > range.from && append('\n')) {
      return true;
    }
    const serializer = serializers[node.type.name];
    if (serializer) {
      return append(serializer({ node, pos, parent, index, range }));
    }
    if (node.isText) {
      return append(node.text ?? '');
    }
    return visitChildren(node, pos + 1);
  };
  const visitChildren = (node: ProseMirrorNode, start: number): boolean => {
    let pos = start;
    for (let index = 0; index < node.childCount; index++) {
      const child = node.child(index);
      if (visit(child, pos, node, index)) {
        return true;
      }
      pos += child.nodeSize;
    }
    return false;
  };
  visitChildren(doc, 0);
  return line.trim();
}

export async function setupEditor({
  projectId,
  filename,
  entryContext,
  initialFile,
  sync,
  onSave,
  onSaveError,
  writeFile,
  mediaFileSizeLimit,
  onMediaRejected,
}: {
  projectId: ProjectId;
  filename?: string;
  entryContext?: string;
  initialFile?: SandboxFile;
  sync?: EditorSyncContext;
  onSave: (content: { markdown: string; summary: string }) => void;
  /** Called when saving starts failing, and when it works again. */
  onSaveError?: (failing: boolean) => void;
  writeFile: (path: string, file: SandboxFile) => void;
  /** Read each time a file is put into the document. */
  mediaFileSizeLimit: () => number;
  onMediaRejected: (file: OversizedMediaFile) => void;
}) {
  const fileDir = filename ? dirname(filename) : '';
  let basePath = filename && relative(entryContext || '', dirname(filename));
  if (basePath?.startsWith('.')) {
    basePath = undefined;
  }

  // The file on disk is what saving compares the document with, also when
  // the document comes from IndexedDB or the server instead of the file.
  const markdown = (await initialFile?.text()) ?? '';
  const doc = new Y.Doc();
  const meta = doc.getMap<string>(MARKDOWN_META);
  const hasContent = () => doc.getXmlFragment('default').length > 0;
  const recordMarkdown = (editor: Editor, markdown?: string) => {
    doc.transact(() => {
      const notations = currentNotations(editor);
      if (meta.get(NOTATIONS_KEY) !== notations) {
        meta.set(NOTATIONS_KEY, notations);
      }
      if (markdown !== undefined) {
        const { frontmatter } = parseMarkdown(editor, markdown);
        // An empty record removes the file's frontmatter, so it is only
        // made by removing recorded frontmatter, not by a file without any.
        const recorded = meta.get(FRONTMATTER_KEY);
        if (recorded !== frontmatter && (frontmatter || recorded)) {
          meta.set(FRONTMATTER_KEY, frontmatter);
        }
      }
    });
  };
  // Read on every write, by the extension: IndexedDB, the server and other
  // clients can change the record at any time.
  const documentRecord = (): DocumentRecord => ({
    notations: meta.get(NOTATIONS_KEY) ?? null,
    frontmatter: meta.get(FRONTMATTER_KEY),
  });
  // Editor state is persisted to IndexedDB keyed by a stable project + file
  // path. contentId is regenerated on every load, so it cannot serve as the
  // persistence key.
  const persistence = filename
    ? new IndexeddbPersistence(editorPersistenceKey(projectId, filename), doc)
    : undefined;
  const savedState = persistence && createSavedState(persistence, doc);

  // What IndexedDB and the server hold may be what the file was written
  // from, so the changes they bring are saved only once they are known not
  // to be.
  let loading = true;
  let failed = false;
  // Between keystrokes rather than in the middle of handling one.
  const saveWhenIdle = whenIdle(
    (editor: Editor) => {
      let markdown: string;
      try {
        markdown = getMarkdown(editor);
      } catch (error) {
        // Saving it would change what the file means; the file keeps its
        // last good state, and the next edit tries again.
        if (error instanceof MarkdownWriteError) {
          if (!failed) {
            failed = true;
            console.error(error);
            onSaveError?.(true);
          }
          return;
        }
        throw error;
      }
      if (failed) {
        failed = false;
        onSaveError?.(false);
      }
      setMarkdownBaseline(editor, markdown);
      onSave({ markdown, summary: getEditorSummary(editor) });
      savedState?.record(markdown);
    },
    { timeout: 1000 },
  );
  const saveContent = debounce(saveWhenIdle, SAVE_DELAY, { trailing: true });

  const extensions = [
    PubExtensions.configure({
      basePath,
      fileDir,
      imageSaver: createSandboxImageSaver({
        fileDir,
        writeFile,
        mediaFileSizeLimit,
        onOversized: onMediaRejected,
      }),
      onFileDrop: (editor, files, pos) => {
        insertImageFiles({ editor, files, pos });
      },
      onFilePaste: (editor, files) => {
        insertImageFiles({ editor, files });
      },
      onSetMarkdown: (editor) =>
        recordMarkdown(editor, editor.storage.pubMarkdown.baseline),
      documentRecord,
      onDrop: (editor, payload, pos) => {
        switch (payload.type) {
          case 'asset':
            insertExistingAsset({
              editor,
              assetPath: payload.path,
              pos,
            });
            return;
        }
      },
    }),
    MathTypesetting.configure({ typesetter: temmlTypesetter }),
    CodeHighlighting.configure({ highlighter: workerHighlighter }),
    Placeholder.configure({
      placeholder: 'Start typing...',
    }),
    ...createEditorMenuExtensions(),
    Collaboration.configure({
      document: doc,
    }),
    YUndoCursorFix,
  ] satisfies Extensions;

  const editor = new Editor({
    extensions,
    onUpdate: ({ editor }) => {
      if (!loading) {
        saveContent(editor);
      }
    },
  });

  setMarkdownBaseline(editor, markdown);

  let syncProvider: SyncProvider | undefined;
  editor.on('destroy', () => {
    saveContent.cancel();
    saveWhenIdle.cancel();
    syncProvider?.disconnect();
    persistence?.destroy();
    doc.destroy();
  });

  // Load any previously persisted state first, then pull whatever the server
  // already has for this file. Seeding from the on-disk markdown only happens
  // when neither IndexedDB nor the server had any history — that keeps a
  // second tab from re-seeding an empty Y.Doc on top of the server's state.
  if (persistence) {
    await persistence.whenSynced;
  }
  if (sync && filename) {
    syncProvider = await startEditorSync({
      doc,
      sync,
      projectId,
      filename,
    });
  }
  // Content without the record was read by an earlier editor and means
  // nothing certain now, so it is read from the file anew.
  const unrecorded = hasContent() && meta.get(NOTATIONS_KEY) === undefined;
  const fromFile = !hasContent() || unrecorded;
  if (fromFile) {
    if (markdown.trim() || unrecorded) {
      editor.commands.setMarkdown(markdown, { emitUpdate: false });
    } else {
      recordMarkdown(editor, markdown);
    }
    savedState?.record(markdown);
  }
  // Before the await: a change that lands while the record is read is then
  // either in the compared snapshot or saved by its own update.
  loading = false;
  if (!fromFile && !(await savedState?.matches(markdown))) {
    // Edits made too shortly before the tab was closed, and changes of other
    // clients, reach the file only through this save.
    saveContent(editor);
  }

  return editor;
}
