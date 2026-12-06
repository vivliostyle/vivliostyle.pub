import type { Editor } from '@tiptap/core';
import themeCss from '@vivliostyle/theme-base?inline';
import { createRoot } from 'react-dom/client';
import { userEvent } from 'vitest/browser';

import {
  AFTER_DOT,
  editPoint,
  keystroke,
  load,
  pasteContent,
  pasteHtml,
  save,
  saveAfterDot,
  saveTrailingSpace,
  TRAILING_SPACE,
  type TypedBeforeSave,
  typedText,
} from '@v/tiptap-extensions/testdata/complexity/operations';
import type {
  Operation,
  Session,
} from '@v/tiptap-extensions/testing/complexity';
import { ContentEditorView } from '../../src/components/content-editor/view';
import { setupEditor } from '../../src/libs/editor';
import { SandboxFile } from '../../src/libs/sandbox/file';
import type { ProjectId } from '../../src/stores/proxies/project';
import { afterNextPaint, type BrowserMetric } from './browser-timing';

const FILENAME = 'manuscript.md';

// The editor saves a second after the last change.
const SAVE_TIMEOUT = 10_000;

interface OpenEditor {
  editor: Editor;
  /** Resolves with the next markdown the editor saves. */
  nextSave(): Promise<string>;
  close(): void;
}

/**
 * The editor as the app sets it up and shows it, kept in IndexedDB under a
 * project of its own, in a pane as high as the window. Its frame is the
 * theme the app starts a project with.
 */
async function openEditor(markdown: string): Promise<OpenEditor> {
  const projectId = crypto.randomUUID() as ProjectId;
  const saves: PromiseWithResolvers<string>[] = [];
  const editor = await setupEditor({
    projectId,
    filename: FILENAME,
    initialFile: new SandboxFile('text/markdown', markdown),
    onSave: ({ markdown }) => {
      for (const save of saves.splice(0)) {
        save.resolve(markdown);
      }
    },
    onSaveError: (failing) => {
      if (failing) {
        for (const save of saves.splice(0)) {
          save.reject(new Error('The editor could not save the document'));
        }
      }
    },
    writeFile: () => {},
    mediaFileSizeLimit: () => Number.POSITIVE_INFINITY,
    onMediaRejected: () => {},
  });
  const pane = document.createElement('div');
  pane.style.height = '100vh';
  pane.style.overflow = 'auto';
  document.body.append(pane);
  const root = createRoot(pane);
  root.render(<ContentEditorView editor={editor} bundledCss={themeCss} />);
  while (!editor.isInitialized || !editor.view.dom.isConnected) {
    await afterNextPaint();
  }
  return {
    editor,
    nextSave() {
      const save = Promise.withResolvers<string>();
      saves.push(save);
      const timeout = setTimeout(
        () => save.reject(new Error('The editor did not save')),
        SAVE_TIMEOUT,
      );
      return save.promise.finally(() => clearTimeout(timeout));
    },
    close() {
      root.unmount();
      editor.destroy();
      pane.remove();
      indexedDB.deleteDatabase(`viola:editor:${projectId}:${FILENAME}`);
    },
  };
}

/** Puts the caret at the end of the paragraph to edit, and focuses it. */
async function placeCaret(editor: Editor): Promise<number> {
  const at = editPoint(editor.state.doc);
  editor.commands.focus(at, { scrollIntoView: true });
  // The command focuses the view in the next animation frame.
  await afterNextPaint();
  return at;
}

/** Presses the keys one at a time, each shown before the next is pressed. */
async function typeKeys(text: string): Promise<void> {
  for (const key of text) {
    await userEvent.keyboard(key);
    await afterNextPaint();
  }
}

/**
 * Puts the HTML on the clipboard with a copy the browser dispatches, as it
 * does for the editor that has the focus.
 */
async function copyHtml(html: string): Promise<void> {
  const copied = new Promise<void>((resolve) => {
    window.addEventListener(
      'copy',
      (event) => {
        event.clipboardData?.setData('text/html', html);
        event.preventDefault();
        event.stopImmediatePropagation();
        resolve();
      },
      { capture: true, once: true },
    );
  });
  // Dispatched in a task of its own after the key press.
  await userEvent.copy();
  await copied;
}

async function paste(editor: Editor): Promise<void> {
  const before = editor.state.doc;
  const pasted = new Promise((resolve) =>
    window.addEventListener('paste', resolve, { once: true }),
  );
  // Dispatched in a task of its own after the key press.
  await userEvent.paste();
  await pasted;
  await afterNextPaint();
  if (editor.state.doc.eq(before)) {
    throw new Error('Pasting left the document as it was');
  }
}

/** Reading the markdown into an editor that is already shown. */
const browserLoad: Operation = {
  name: 'Loading',
  open: ({ markdown }): Session => {
    let opened: OpenEditor | null = null;
    return {
      async prepare() {
        opened?.close();
        opened = await openEditor('');
      },
      run() {
        opened?.editor.commands.setMarkdown(markdown, { emitUpdate: false });
      },
      close() {
        opened?.close();
      },
    };
  },
};

// A run leaves a save pending, which the next waits for, so that no run
// measures the save of the one before.

const browserKeystroke: Operation = {
  name: 'Typing',
  open: async ({ markdown, edit }): Promise<Session> => {
    const opened = await openEditor(markdown);
    const at = await placeCaret(opened.editor);
    const text = typedText(edit);
    let typed = false;
    return {
      async prepare() {
        if (typed) {
          const saved = opened.nextSave();
          const { state, view } = opened.editor;
          view.dispatch(state.tr.delete(at, state.selection.from));
          await saved;
        }
        await placeCaret(opened.editor);
      },
      async run() {
        typed = true;
        await typeKeys(text);
      },
      close: () => opened.close(),
    };
  },
};

/** Waiting for the save that follows pasting `edit` units of content. */
const browserSave: Operation = {
  name: 'Saving',
  open: ({ markdown, edit }): Session => {
    let opened: OpenEditor | null = null;
    let saved: Promise<string> | null = null;
    return {
      // A new editor each time: one that saved this body before has its
      // read-back parse cached.
      async prepare() {
        opened?.close();
        const html = await pasteHtml(edit);
        opened = await openEditor(markdown);
        await placeCaret(opened.editor);
        await copyHtml(html);
        await paste(opened.editor);
        saved = opened.nextSave();
      },
      async run() {
        await saved;
      },
      close() {
        opened?.close();
      },
    };
  },
};

function browserSavingAfterTyping(
  name: string,
  { saved, typed }: TypedBeforeSave,
): Operation {
  return {
    name,
    open: ({ markdown }): Session => {
      let opened: OpenEditor | null = null;
      let saving: Promise<string> | null = null;
      return {
        async prepare() {
          opened?.close();
          opened = await openEditor(markdown);
          await placeCaret(opened.editor);
          if (saved) {
            const savedFirst = opened.nextSave();
            await typeKeys(saved);
            await savedFirst;
          }
          await typeKeys(typed);
          saving = opened.nextSave();
        },
        async run() {
          await saving;
        },
        close() {
          opened?.close();
        },
      };
    },
  };
}

const browserPaste: Operation = {
  name: 'Pasting',
  open: async ({ markdown, edit }): Promise<Session> => {
    const html = await pasteHtml(edit);
    const opened = await openEditor(markdown);
    await placeCaret(opened.editor);
    await copyHtml(html);
    let saved: Promise<string> | null = null;
    return {
      async prepare() {
        await saved;
        opened.editor.commands.setMarkdown(markdown, { emitUpdate: false });
        await placeCaret(opened.editor);
      },
      async run() {
        await paste(opened.editor);
        saved = opened.nextSave();
      },
      close() {
        // Closing the editor cancels the save the last run left pending.
        saved?.catch(() => {});
        opened.close();
      },
    };
  },
};

export interface BrowserOperation {
  operation: Operation;
  /** What the operation does that the metric measures. */
  metrics: readonly BrowserMetric[];
}

/** What the browser runs and measures for each operation declarations name. */
export const browserOperations = new Map<Operation, BrowserOperation>([
  [
    load,
    {
      operation: browserLoad,
      metrics: ['nextPaint', 'longestTask', 'longTasks'],
    },
  ],
  [
    keystroke,
    {
      operation: browserKeystroke,
      metrics: ['nextPaint', 'eventTiming', 'longTasks'],
    },
  ],
  // The save runs a second after the paste, so its next paint is that wait.
  [save, { operation: browserSave, metrics: ['longestTask', 'longTasks'] }],
  [
    saveTrailingSpace,
    {
      operation: browserSavingAfterTyping(
        saveTrailingSpace.name,
        TRAILING_SPACE,
      ),
      metrics: ['longestTask', 'longTasks'],
    },
  ],
  [
    saveAfterDot,
    {
      operation: browserSavingAfterTyping(saveAfterDot.name, AFTER_DOT),
      metrics: ['longestTask', 'longTasks'],
    },
  ],
  // The paste comes in a task after the key press's, and so outside the
  // interaction Event Timing gives the key press.
  [
    pasteContent,
    { operation: browserPaste, metrics: ['nextPaint', 'longTasks'] },
  ],
]);
