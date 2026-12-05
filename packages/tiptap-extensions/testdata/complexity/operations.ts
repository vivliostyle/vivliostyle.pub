import { Collaboration } from '@tiptap/extension-collaboration';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { TextSelection } from '@tiptap/pm/state';
import * as Y from 'yjs';

import { PubExtensions } from '../../src/index';
import type { Operation, Session } from '../../testing/complexity';
import { createDomDriver } from '../../testing/dom-driver';
import type { EditorDriver } from '../../testing/driver';
import { loadMarkdown, saveMarkdown } from '../../testing/editor-io';
import { copy, paste, run, type } from '../../testing/steps';
import { EDIT_POINT, PASTE_UNIT } from './fixtures';

/**
 * The editor as the app sets it up, as far as this package has it: mounted,
 * and kept in a Y.Doc. The app's menus and math typesetting are not here.
 */
export function createEditorDriver(): EditorDriver {
  return createDomDriver([
    PubExtensions.configure({}),
    Collaboration.configure({ document: new Y.Doc() }),
  ]);
}

/** The end of the paragraph an operation edits. */
export function editPoint(doc: ProseMirrorNode): number {
  let at = -1;
  doc.descendants((node, pos) => {
    if (at === -1 && node.isTextblock && node.textContent === EDIT_POINT) {
      at = pos + node.nodeSize - 1;
    }
    return at === -1;
  });
  if (at === -1) {
    throw new Error(`The document has no paragraph "${EDIT_POINT}"`);
  }
  return at;
}

function placeCaret(driver: EditorDriver): number {
  const { state, view } = driver.editor;
  const at = editPoint(state.doc);
  view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, at)));
  return at;
}

function openEditor(markdown: string): EditorDriver {
  const driver = createEditorDriver();
  loadMarkdown(driver.editor, markdown);
  placeCaret(driver);
  return driver;
}

const pastedHtml = new Map<number, string>();

/** What the editor puts on the clipboard copying `units` units of content. */
export async function pasteHtml(units: number): Promise<string> {
  let html = pastedHtml.get(units);
  if (html === undefined) {
    const driver = createEditorDriver();
    try {
      loadMarkdown(driver.editor, Array(units).fill(PASTE_UNIT).join('\n'));
      await driver.perform(run('select all', (e) => e.commands.selectAll()));
      await driver.perform(copy());
      html = driver.clipboard?.()?.html ?? '';
    } finally {
      driver.destroy();
    }
    pastedHtml.set(units, html);
  }
  return html;
}

// Typed one key at a time, as the user types, into the paragraph to edit.
const TYPED = 'Typing goes on, one key at a time. ';

/** What an operation that types `length` characters types. */
export function typedText(length: number): string {
  return TYPED.repeat(Math.ceil(length / TYPED.length)).slice(0, length);
}

export const load: Operation = {
  name: 'Loading',
  open: ({ markdown }): Session => {
    let driver: EditorDriver | null = null;
    return {
      prepare() {
        driver?.destroy();
        driver = createEditorDriver();
      },
      run() {
        if (driver) {
          loadMarkdown(driver.editor, markdown);
        }
      },
      close() {
        driver?.destroy();
      },
    };
  },
};

/** Typing `edit` characters, one key at a time. */
export const keystroke: Operation = {
  name: 'Typing',
  open: ({ markdown, edit }): Session => {
    const driver = openEditor(markdown);
    const at = driver.editor.state.selection.from;
    const text = typedText(edit);
    return {
      prepare() {
        const { state, view } = driver.editor;
        if (state.selection.from !== at) {
          const tr = state.tr.delete(at, state.selection.from);
          view.dispatch(tr.setSelection(TextSelection.create(tr.doc, at)));
        }
      },
      run: () => driver.perform(type(text)),
      close: () => driver.destroy(),
    };
  },
};

/**
 * A mounted editor is held by the timer it starts on creation, and a
 * benchmark's iterations let no timer run: without this, every editor made
 * so far stays in memory.
 */
function letTimersRun(): Promise<unknown> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/** Saving after `edit` units of content were pasted. */
export const save: Operation = {
  name: 'Saving',
  open: async ({ markdown, edit }): Promise<Session> => {
    const html = await pasteHtml(edit);
    let driver: EditorDriver | null = null;
    return {
      // A new editor each time: one that saved this body before has its
      // read-back parse cached.
      async prepare() {
        driver?.destroy();
        await letTimersRun();
        driver = openEditor(markdown);
        await driver.perform(paste({ html }));
      },
      run() {
        if (driver) {
          saveMarkdown(driver.editor);
        }
      },
      close() {
        driver?.destroy();
      },
    };
  },
};

/**
 * What is typed for a save that reads back more than the blocks around the
 * change, typed after `saved` was typed and saved, one key at a time.
 */
export interface TypedBeforeSave {
  saved: string;
  typed: string;
}

/**
 * A paragraph ending in a space, which is written as an entity, so that the
 * block is written again until it reads back on its own.
 */
export const TRAILING_SPACE: TypedBeforeSave = { saved: '', typed: 'wxyz ' };

/**
 * A word typed after a dot, which is read as markdown on every key to see
 * whether it is a bare URL.
 */
export const AFTER_DOT: TypedBeforeSave = { saved: ' mno.', typed: 'wxyz' };

function savingAfterTyping(
  name: string,
  { saved, typed }: TypedBeforeSave,
): Operation {
  return {
    name,
    open: ({ markdown }): Session => {
      let driver: EditorDriver | null = null;
      return {
        async prepare() {
          driver?.destroy();
          await letTimersRun();
          driver = openEditor(markdown);
          if (saved) {
            await driver.perform(type(saved));
            saveMarkdown(driver.editor);
          }
          await driver.perform(type(typed));
        },
        run() {
          if (driver) {
            saveMarkdown(driver.editor);
          }
        },
        close() {
          driver?.destroy();
        },
      };
    },
  };
}

export const saveTrailingSpace = savingAfterTyping(
  'Saving a paragraph ending in a space',
  TRAILING_SPACE,
);

export const saveAfterDot = savingAfterTyping(
  'Saving a word typed after a dot',
  AFTER_DOT,
);

/** Pasting `edit` units of content as the editor copies them. */
export const pasteContent: Operation = {
  name: 'Pasting',
  open: async ({ markdown, edit }): Promise<Session> => {
    const driver = openEditor(markdown);
    const html = await pasteHtml(edit);
    return {
      prepare() {
        loadMarkdown(driver.editor, markdown);
        placeCaret(driver);
      },
      run: () => driver.perform(paste({ html })),
      close: () => driver.destroy(),
    };
  },
};
