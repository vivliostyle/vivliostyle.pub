import { ListItem, ListKeymap } from '@tiptap/extension-list';
import { type EditorState, TextSelection } from '@tiptap/pm/state';

function isInListItemContinuation(state: EditorState): boolean {
  const { $from } = state.selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    if ($from.node(depth).type.name === 'listItem') {
      return $from.index(depth) > 0;
    }
  }
  return false;
}

export const PubListKeymap = ListKeymap.extend({
  addKeyboardShortcuts() {
    const shortcuts = this.parent?.() ?? {};
    // ListKeymap lifts the whole item when Backspace is pressed at the start
    // of any block in it; past the first one, ProseMirror's join is wanted.
    // It reads the positions around a text caret, and throws at a gap cursor
    // right after a list.
    const backspace =
      (name: string): (typeof shortcuts)[string] =>
      (props) =>
        props.editor.state.selection instanceof TextSelection &&
        !isInListItemContinuation(props.editor.state) &&
        (shortcuts[name]?.(props) ?? false);
    return {
      ...shortcuts,
      Backspace: backspace('Backspace'),
      'Mod-Backspace': backspace('Mod-Backspace'),
    };
  },
});

// Tab and Shift-Tab are the structure Tab's, which moves a block in an item
// on its own and an item only from its first block.
export const PubListItem = ListItem.extend({
  addKeyboardShortcuts() {
    const shortcuts = this.parent?.() ?? {};
    return Object.fromEntries(
      Object.entries(shortcuts).filter(
        ([key]) => key !== 'Tab' && key !== 'Shift-Tab',
      ),
    );
  },
});
