import { Editor } from '@tiptap/core';
import { afterEach, describe, expect, it } from 'vitest';

import { PubExtensions } from '@v/tiptap-extensions';
import { defaultEditorMenuConfig, resolveMenuEntries } from './config';
import { selectionToolbarState } from './toolbar';

import './commands';

let editor: Editor | undefined;

afterEach(() => {
  editor?.destroy();
  editor = undefined;
});

const entries = resolveMenuEntries(
  defaultEditorMenuConfig.selection.items,
  'selection',
);

function createEditor(): Editor {
  editor = new Editor({
    element: null,
    extensions: [PubExtensions.configure({})],
    content: {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'first' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'second' }] },
      ],
    },
  });
  editor.isFocused = true;
  return editor;
}

describe('selectionToolbarState', () => {
  it('is null while the toolbar is hidden and the selection is collapsed', () => {
    const editor = createEditor();
    editor.commands.setTextSelection(2);
    expect(selectionToolbarState(entries, editor, false)).toBeNull();
    expect(selectionToolbarState(entries, editor, true)).not.toBeNull();
  });

  it('is null while the toolbar is hidden and the editor is blurred', () => {
    const editor = createEditor();
    editor.commands.setTextSelection({ from: 1, to: 6 });
    editor.isFocused = false;
    expect(selectionToolbarState(entries, editor, false)).toBeNull();
    expect(selectionToolbarState(entries, editor, true)).not.toBeNull();
  });

  it('stays the same over an edit that changes nothing the toolbar shows', () => {
    const editor = createEditor();
    editor.commands.setTextSelection({ from: 1, to: 6 });
    const before = selectionToolbarState(entries, editor, false);
    const { tr, doc, schema } = editor.state;
    editor.view.dispatch(tr.insert(doc.content.size - 1, schema.text('er')));
    expect(editor.getText()).toBe('first\n\nseconder');
    expect(selectionToolbarState(entries, editor, false)).toBe(before);
  });

  it('changes when a button would show differently', () => {
    const editor = createEditor();
    editor.commands.setTextSelection({ from: 1, to: 6 });
    const before = selectionToolbarState(entries, editor, false);
    editor.commands.toggleBold();
    expect(selectionToolbarState(entries, editor, false)).not.toBe(before);
  });
});
