import { Editor } from '@tiptap/core';
import {
  AllSelection,
  NodeSelection,
  type Selection,
  TextSelection,
} from '@tiptap/pm/state';
import { afterEach, describe, expect, it } from 'vitest';

import { PubExtensions } from './index';
import { selectedAtoms } from './selected-atoms';

let editor: Editor | undefined;

afterEach(() => {
  editor?.destroy();
  editor = undefined;
});

function load(markdown: string): Editor {
  editor = new Editor({
    element: null,
    extensions: [PubExtensions.configure({})],
    content: { type: 'doc', content: [{ type: 'paragraph' }] },
  });
  editor.commands.setMarkdown(markdown);
  return editor;
}

function selectedIn(
  markdown: string,
  select: (editor: Editor) => Selection,
): string[] {
  const editor = load(markdown);
  const state = editor.state.apply(
    editor.state.tr.setSelection(select(editor)),
  );
  return selectedAtoms(state)
    .find()
    .map(
      (decoration) =>
        state.doc.nodeAt(decoration.from)?.type.name ?? String(decoration.from),
    );
}

const range = (from: number, to: number) => (editor: Editor) =>
  TextSelection.create(editor.state.doc, from, to);

// `a $x$ b`: the math is at 3.
const MATH = 'a $x$ b';
// `a`, the rule and `b`: the rule is at 3, and `b` starts at 5.
const RULE = 'a\n\n---\n\nb\n';

describe('atoms shown selected', () => {
  it('marks an atom in text that a range covers', () => {
    expect(selectedIn(MATH, range(1, 6))).toEqual(['math']);
  });

  it('marks a block atom between the blocks a range spans', () => {
    expect(selectedIn(RULE, range(1, 5))).toEqual(['horizontalRule']);
  });

  it('marks every atom of a selection of the whole document', () => {
    expect(
      selectedIn(RULE, (editor) => new AllSelection(editor.state.doc)),
    ).toEqual(['horizontalRule']);
  });

  it('leaves an atom the range ends next to', () => {
    expect(selectedIn(MATH, range(1, 3))).toEqual([]);
    expect(selectedIn(MATH, range(4, 6))).toEqual([]);
  });

  it('leaves a selected node to its own class', () => {
    expect(
      selectedIn(MATH, (editor) => NodeSelection.create(editor.state.doc, 3)),
    ).toEqual([]);
  });

  it('marks nothing for a caret', () => {
    expect(selectedIn(MATH, range(3, 3))).toEqual([]);
  });
});
