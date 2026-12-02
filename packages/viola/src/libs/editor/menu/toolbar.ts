import type { Editor } from '@tiptap/core';
import type { EditorState } from '@tiptap/pm/state';
import { AllSelection, NodeSelection, TextSelection } from '@tiptap/pm/state';

import { flattenCommands } from './config';
import type { ResolvedMenuEntry } from './types';

// Inline nodes without text of their own, whose commands the toolbar holds.
const SELECTABLE_INLINE_NODES = new Set(['math', 'footnoteReference']);

/** Whether the selection is one the selection toolbar shows for. */
export function hasToolbarSelection(state: EditorState): boolean {
  const { selection } = state;
  if (selection instanceof NodeSelection) {
    return SELECTABLE_INLINE_NODES.has(selection.node.type.name);
  }
  if (
    selection.empty ||
    !(selection instanceof TextSelection || selection instanceof AllSelection)
  ) {
    return false;
  }
  return state.doc.textBetween(selection.from, selection.to).length > 0;
}

/**
 * What the selection toolbar's buttons show of the editor, as a value that
 * changes only when they would render differently, or `null` while the
 * toolbar is hidden and cannot be about to show.
 */
export function selectionToolbarState(
  entries: readonly ResolvedMenuEntry[],
  editor: Editor,
  visible: boolean,
): string | null {
  // A collapsed selection or a blurred editor never shows the toolbar, and
  // whatever shows it next changes the selection or focuses the editor.
  if (!visible && (editor.state.selection.empty || !editor.isFocused)) {
    return null;
  }
  return JSON.stringify(
    flattenCommands(entries).map((command) =>
      (command.isVisible?.(editor) ?? true)
        ? [
            command.isActive?.(editor) ?? false,
            command.isEnabled?.(editor) ?? true,
            command.value?.(editor) ?? null,
          ]
        : null,
    ),
  );
}
