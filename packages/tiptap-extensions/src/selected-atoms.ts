import { Extension } from '@tiptap/core';
import {
  type EditorState,
  NodeSelection,
  Plugin,
  PluginKey,
} from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

/**
 * Marks with `data-selected` every node without content of its own that a
 * range selection covers. The browser paints no selection on what such a node
 * shows, as on a rule, generated text or typeset math. A node selection is
 * shown by the node's own class instead.
 */
export function selectedAtoms(state: EditorState): DecorationSet {
  const { selection } = state;
  if (selection.empty || selection instanceof NodeSelection) {
    return DecorationSet.empty;
  }
  const { from, to } = selection;
  const found: Decoration[] = [];
  state.doc.nodesBetween(from, to, (node, pos) => {
    if (!node.isAtom || node.isText) {
      return true;
    }
    if (from <= pos && pos + node.nodeSize <= to) {
      found.push(
        Decoration.node(pos, pos + node.nodeSize, { 'data-selected': '' }),
      );
    }
    return false;
  });
  return DecorationSet.create(state.doc, found);
}

export const SelectedAtoms = Extension.create({
  name: 'selectedAtoms',

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('selectedAtoms'),
        props: { decorations: selectedAtoms },
      }),
    ];
  },
});
