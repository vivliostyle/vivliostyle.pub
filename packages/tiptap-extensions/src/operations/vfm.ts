import { type Editor, getMarkRange } from '@tiptap/core';
import type { Mark, Node as ProseMirrorNode } from '@tiptap/pm/model';
import { type EditorState, NodeSelection } from '@tiptap/pm/state';

import { hasDocumentNotation, parseMarkdown } from '../markdown/extension';
import {
  type InlineAttributes,
  isAttributeName,
  writableAttributes,
} from '../markdown/notations/vfm/attributes';
import { findInlineAtCaret } from '../markdown/notations/vfm/commands';
import { footnoteIdentifier } from '../markdown/notations/vfm/footnote-definitions';
import { isWritableMath } from '../markdown/notations/vfm/math';

/** The node of one of the types that a node selection selects. */
export function selectedNodeOf(
  state: EditorState,
  name: string,
): ProseMirrorNode | null {
  const { selection } = state;
  return selection instanceof NodeSelection && selection.node.type.name === name
    ? selection.node
    : null;
}

/** The ruby the selection is in, that it is, or that is next to the caret. */
export function selectedRuby(state: EditorState): ProseMirrorNode | null {
  return findInlineAtCaret(state, 'ruby')?.node ?? null;
}

/**
 * Whether `$latex$` or `$$latex$$` reads back as that math where it is
 * written on its own.
 */
export function isMathSource(
  editor: Editor,
  latex: string,
  display: boolean,
): boolean {
  if (!isWritableMath(latex, display)) {
    return false;
  }
  const fence = display ? '$$' : '$';
  const { doc } = parseMarkdown(editor, `${fence}${latex}${fence}`);
  const math = doc.childCount === 1 ? doc.child(0) : null;
  return (
    math?.childCount === 1 &&
    math.child(0).type.name === 'math' &&
    math.child(0).attrs.latex === latex &&
    math.child(0).attrs.display === display
  );
}

/** The labels a document's references use, and the definitions it has. */
function footnoteLabels(doc: ProseMirrorNode): string[] {
  const labels: string[] = [];
  doc.descendants((node) => {
    if (
      node.type.name === 'footnoteReference' ||
      node.type.name === 'footnoteDefinition'
    ) {
      labels.push(String(node.attrs.label));
    } else if (node.isTextblock && node.type.spec.code) {
      for (const match of node.textContent.matchAll(/^\[\^([^\]\s]+)\]:/gm)) {
        labels.push(match[1]);
      }
    }
  });
  return labels;
}

/** The number after the largest numeric label in the document. */
export function nextFootnoteLabel(doc: ProseMirrorNode): string {
  let largest = 0;
  for (const label of footnoteLabels(doc)) {
    if (/^\d+$/.test(label)) {
      largest = Math.max(largest, Number(label));
    }
  }
  return String(largest + 1);
}

const ATTRIBUTED_MARKS = ['link', 'bold', 'italic', 'strike', 'code'];

export interface AttributedMark {
  mark: Mark;
  from: number;
  to: number;
}

/**
 * The mark around the selection that attributes would follow, i.e. the one
 * that reaches furthest, as it is written outermost.
 */
export function attributedMarkOf(state: EditorState): AttributedMark | null {
  const { $from, from, to } = state.selection;
  if (!$from.parent.isTextblock || $from.parent.type.spec.code) {
    return null;
  }
  // Right after an element, the caret is where its attributes are written,
  // though text typed there would not take its mark.
  const marks =
    from === to
      ? (($from.nodeBefore ?? $from.nodeAfter)?.marks ?? [])
      : (state.doc.nodeAt(from)?.marks ?? $from.marks());
  let best: AttributedMark | null = null;
  for (const mark of marks) {
    if (!ATTRIBUTED_MARKS.includes(mark.type.name)) {
      continue;
    }
    const range =
      getMarkRange($from, mark.type, mark.attrs) ??
      getMarkRange(state.doc.resolve(from + 1), mark.type, mark.attrs);
    if (!range || range.from > from || range.to < to) {
      continue;
    }
    if (!best || range.to - range.from > best.to - best.from) {
      best = { mark, ...range };
    }
  }
  return best;
}

/**
 * The attributes to keep on an element, `null` for none, or false when
 * markdown cannot hold them, or the document's definitions do not read
 * attributes.
 */
function inlineAttributesToWrite(
  editor: Editor,
  attributes: InlineAttributes | null,
): InlineAttributes | null | false {
  const written =
    attributes && Object.keys(attributes).length > 0
      ? writableAttributes(attributes)
      : null;
  if (
    !hasDocumentNotation(editor, 'inlineAttributes') ||
    (attributes && Object.keys(attributes).length > 0 && !written) ||
    Object.keys(attributes ?? {}).some((name) => !isAttributeName(name))
  ) {
    return false;
  }
  return written;
}

/**
 * Gives the mark the attributes, or takes them away with `null`. False when
 * markdown cannot hold them there, or the document's definitions do not
 * read attributes.
 */
export function setMarkAttributes(
  editor: Editor,
  { mark, from, to }: AttributedMark,
  attributes: InlineAttributes | null,
): boolean {
  const written = inlineAttributesToWrite(editor, attributes);
  if (written === false) {
    return false;
  }
  const next = mark.type.create({ ...mark.attrs, attributes: written });
  editor
    .chain()
    .command(({ tr }) => {
      tr.removeMark(from, to, mark).addMark(from, to, next);
      return true;
    })
    .run();
  return true;
}

const IMAGES = ['image', 'inlineImage'];

/** The image that the selection selects, a figure or one in text. */
export function selectedImage(
  state: EditorState,
): { node: ProseMirrorNode; pos: number } | null {
  const { selection } = state;
  return selection instanceof NodeSelection &&
    IMAGES.includes(selection.node.type.name)
    ? { node: selection.node, pos: selection.from }
    : null;
}

/**
 * Gives the selected image the attributes, or takes them away with `null`.
 * False when no image is selected, markdown cannot hold them, or the
 * document's definitions do not read attributes.
 */
export function setImageAttributes(
  editor: Editor,
  attributes: InlineAttributes | null,
): boolean {
  const image = selectedImage(editor.state);
  const written = inlineAttributesToWrite(editor, attributes);
  if (!image || written === false) {
    return false;
  }
  // An attribute step keeps the image selected.
  editor
    .chain()
    .command(({ tr }) => {
      tr.setNodeAttribute(image.pos, 'attributes', written);
      return true;
    })
    .run();
  return true;
}

/** The heading that holds the whole selection. */
export function selectedHeading(state: EditorState): ProseMirrorNode | null {
  const { $from, $to } = state.selection;
  return $from.parent.type.name === 'heading' && $from.sameParent($to)
    ? $from.parent
    : null;
}

/** The innermost list item that holds the selection. */
export function selectedListItem(state: EditorState): ProseMirrorNode | null {
  const { $from } = state.selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    const node = $from.node(depth);
    if (node.type.name === 'listItem') {
      return node;
    }
  }
  return null;
}

/** The level of the last heading before the selection at the top level. */
export function sectionLevelAt(state: EditorState): number {
  const index = state.selection.$from.index(0);
  for (let i = index; i >= 0; i--) {
    const node = state.doc.maybeChild(i);
    if (node?.type.name === 'heading') {
      return Number(node.attrs.level) || 1;
    }
  }
  return 1;
}

/** Whether the document has a definition of the note `label`. */
export function hasFootnoteDefinition(
  doc: ProseMirrorNode,
  label: string,
): boolean {
  const id = footnoteIdentifier(label);
  let found = false;
  doc.descendants((node) => {
    found ||=
      node.type.name === 'footnoteDefinition' &&
      footnoteIdentifier(String(node.attrs.label ?? '')) === id;
    return !found;
  });
  return found;
}
