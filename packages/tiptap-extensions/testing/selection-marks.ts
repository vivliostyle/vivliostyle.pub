import type { Editor } from '@tiptap/core';
import { GapCursor } from '@tiptap/pm/gapcursor';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import {
  type Selection,
  TextSelection,
  type Transaction,
} from '@tiptap/pm/state';
import { Transform } from '@tiptap/pm/transform';

import { parseMarkdown } from '../src/markdown/extension';
import { serializeDoc } from './editor-io';

/**
 * Stands for the selection in a case's markdown: one mark is the caret, two
 * are the ends of a range, without its direction. U+2038 is punctuation to
 * Unicode, so next to `*` or `_` it can change what the parser reads as
 * emphasis; a case has to check that the marks leave the parse as it is.
 */
export const CARET = '‸';

/**
 * Stands for a gap cursor, the selection between two blocks where no text
 * can go, drawn as a horizontal line. It is written as a paragraph of its own
 * at the gap, inside a quote with the quote's prefix, and a blank line sets
 * it apart from the blocks next to it.
 */
export const GAP = '―';

const GAP_LINE = new RegExp(`^[ >]*${GAP}$`);
const BLANK_LINE = /^[ >]*$/;

function gapLines(lines: readonly string[]): number[] {
  return lines.flatMap((line, index) => (GAP_LINE.test(line) ? [index] : []));
}

export function countSelectionMarks(markdown: string): number {
  return (
    markdown.split(CARET).length - 1 + gapLines(markdown.split('\n')).length
  );
}

export function hasSelectionMarks(markdown: string): boolean {
  return countSelectionMarks(markdown) > 0;
}

// Takes out a gap mark's line together with the blank line that sets it
// apart, after it or, at the end of a container, before it.
function removeGapLines(markdown: string): string {
  const lines = markdown.split('\n');
  for (const index of gapLines(lines).toReversed()) {
    const next = lines[index + 1];
    const previous = lines[index - 1];
    if (next !== undefined && BLANK_LINE.test(next)) {
      lines.splice(index, 2);
    } else if (previous !== undefined && BLANK_LINE.test(previous)) {
      lines.splice(index - 1, 2);
    } else if (next === undefined && previous === undefined) {
      lines.splice(index, 1);
    } else {
      throw new Error(
        `A ${GAP} mark needs a blank line between it and the block next to it`,
      );
    }
  }
  return lines.join('\n');
}

export function removeSelectionMarks(markdown: string): string {
  return removeGapLines(markdown).replaceAll(CARET, '');
}

/**
 * Thrown where a case puts a gap cursor the editor does not allow, which
 * fails the case as the editor behaving otherwise does.
 */
export class MissingGap extends Error {
  override name = 'MissingGap';
}

function isGapMark(node: ProseMirrorNode): boolean {
  return node.type.name === 'paragraph' && node.textContent === GAP;
}

function gapMarkPositions(doc: ProseMirrorNode): number[] {
  const positions: number[] = [];
  doc.descendants((node, pos) => {
    if (isGapMark(node)) {
      positions.push(pos);
    }
    return !node.isTextblock;
  });
  if (positions.length > 1) {
    throw new Error(`Expected at most one ${GAP} mark`);
  }
  return positions;
}

/**
 * The gap cursor the editor's plugins make at `pos`, as the view asks them
 * for one where the DOM selection lands between blocks.
 */
function gapCursorAt(editor: Editor, doc: ProseMirrorNode, pos: number) {
  const $pos = doc.resolve(pos);
  for (const plugin of editor.state.plugins) {
    const selection: Selection | null | undefined =
      plugin.props.createSelectionBetween?.call(
        plugin,
        editor.view,
        $pos,
        $pos,
      );
    if (selection instanceof GapCursor) {
      return selection;
    }
  }
  throw new MissingGap(`The editor allows no gap cursor at ${pos} of ${doc}`);
}

function removeGapMark(doc: ProseMirrorNode): {
  unmarked: Transform;
  gap: number | undefined;
} {
  const unmarked = new Transform(doc);
  const [gap] = gapMarkPositions(doc);
  if (gap !== undefined) {
    const mark = doc.nodeAt(gap);
    unmarked.delete(gap, gap + (mark?.nodeSize ?? 0));
  }
  return { unmarked, gap };
}

function markPositions(doc: ProseMirrorNode): number[] {
  const positions: number[] = [];
  doc.descendants((node, pos) => {
    if (!node.isText || !node.text) {
      return;
    }
    let index = node.text.indexOf(CARET);
    while (index !== -1) {
      positions.push(pos + index);
      index = node.text.indexOf(CARET, index + CARET.length);
    }
  });
  if (positions.length > 2) {
    throw new Error(`Expected at most two ${CARET} marks`);
  }
  return positions;
}

/** The anchor and head the marks stand for, once they are taken out. */
function selectionOf(positions: readonly number[]): [number, number] {
  const [anchor = 0, end] = positions;
  return [anchor, end === undefined ? anchor : end - CARET.length];
}

/**
 * Removes the marks from the loaded document and selects what they marked.
 * Returns how many marks it found in the document's text.
 */
export function takeSelectionMarks(editor: Editor): number {
  const positions = markPositions(editor.state.doc);
  const [gap] = gapMarkPositions(editor.state.doc);
  if (gap !== undefined) {
    if (positions.length > 0) {
      throw new Error(`A ${GAP} mark cannot go with ${CARET} marks`);
    }
    const { tr } = editor.state;
    tr.delete(gap, gap + (tr.doc.nodeAt(gap)?.nodeSize ?? 0));
    tr.setSelection(gapCursorAt(editor, tr.doc, gap));
    editor.view.dispatch(tr.setMeta('addToHistory', false));
    return 1;
  }
  if (positions.length === 0) {
    return 0;
  }
  const { tr } = editor.state;
  for (const pos of positions.toReversed()) {
    tr.delete(pos, pos + CARET.length);
  }
  const [anchor, head] = selectionOf(positions);
  tr.setSelection(TextSelection.create(tr.doc, anchor, head));
  editor.view.dispatch(tr.setMeta('addToHistory', false));
  return positions.length;
}

/**
 * Selects what the marks mark in `marked`, which has to read as the
 * document once the marks are taken out.
 */
export function selectMarked(editor: Editor, marked: string): void {
  const doc = parseMarkdown(editor, marked).doc;
  const { unmarked, gap } = removeGapMark(doc);
  if (gap !== undefined) {
    if (!unmarked.doc.eq(editor.state.doc)) {
      throw new Error(
        `\`select\` marks a gap in ${unmarked.doc}, but the document is ${editor.state.doc}`,
      );
    }
    editor.view.dispatch(
      editor.state.tr.setSelection(gapCursorAt(editor, editor.state.doc, gap)),
    );
    return;
  }
  const positions = markPositions(doc);
  if (positions.length === 0) {
    throw new Error(`\`select\` needs a ${CARET} or ${GAP} mark`);
  }
  for (const pos of positions.toReversed()) {
    unmarked.delete(pos, pos + CARET.length);
  }
  if (!unmarked.doc.eq(editor.state.doc)) {
    throw new Error(
      `\`select\` marks ${unmarked.doc}, but the document is ${editor.state.doc}`,
    );
  }
  const [anchor, head] = selectionOf(positions);
  editor.view.dispatch(
    editor.state.tr.setSelection(
      TextSelection.create(editor.state.doc, anchor, head),
    ),
  );
}

// A mark at the edge of formatted text goes outside the formatting, so the
// same selection is always written the same way.
function insertMark(tr: Transaction, pos: number): void {
  const $pos = tr.doc.resolve(pos);
  const after = $pos.nodeAfter?.marks ?? [];
  const marks = ($pos.nodeBefore?.marks ?? []).filter((mark) =>
    mark.isInSet(after),
  );
  const text: ProseMirrorNode = tr.doc.type.schema.text(CARET, marks);
  tr.insert(pos, text);
}

/** The document as markdown, with the selection written back as marks. */
export function serializeWithSelectionMarks(editor: Editor): string {
  const { selection } = editor.state;
  const { tr } = editor.state;
  if (selection instanceof GapCursor) {
    const { schema } = tr.doc.type;
    tr.insert(selection.head, schema.node('paragraph', null, schema.text(GAP)));
    return serializeDoc(editor, tr.doc);
  }
  if (!(selection instanceof TextSelection)) {
    const type = selection.toJSON().type;
    throw new Error(
      `Selection marks can only stand for a text selection or a gap cursor, but the steps leave a ${type} selection. Leave the marks out of \`expect\` and check the selection in a \`run\` step.`,
    );
  }
  if (!selection.empty) {
    insertMark(tr, selection.to);
  }
  insertMark(tr, selection.from);
  return serializeDoc(editor, tr.doc);
}
