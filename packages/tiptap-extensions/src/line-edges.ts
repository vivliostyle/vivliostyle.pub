import {
  Extension,
  isiOS,
  isMacOS,
  type KeyboardShortcutCommand,
} from '@tiptap/core';
import type { ResolvedPos } from '@tiptap/pm/model';
import { TextSelection } from '@tiptap/pm/state';

/**
 * The start or the end of the line around `$pos` in its textblock, where a
 * hard break or a newline in code ends a line, or null outside a textblock.
 */
function lineEdge($pos: ResolvedPos, side: -1 | 1): number | null {
  let depth = $pos.depth;
  while ($pos.node(depth).isInline) {
    depth--;
  }
  const block = $pos.node(depth);
  if (!block.isTextblock) {
    return null;
  }
  const start = $pos.start(depth);
  const offset = $pos.pos - start;
  const lineBreak = block.type.schema.linebreakReplacement;
  let edge = side < 0 ? 0 : block.content.size;
  const breakAt = (from: number, to: number) => {
    if (side < 0 && to <= offset) {
      edge = Math.max(edge, to);
    } else if (side > 0 && from >= offset) {
      edge = Math.min(edge, from);
    }
  };
  block.descendants((node, pos) => {
    if (node.isText) {
      const text = node.text ?? '';
      for (
        let i = text.indexOf('\n');
        i !== -1;
        i = text.indexOf('\n', i + 1)
      ) {
        breakAt(pos + i, pos + i + 1);
      }
    } else if (node.type === lineBreak) {
      breakAt(pos, pos + node.nodeSize);
    }
  });
  return start + edge;
}

/**
 * Ctrl-A and Ctrl-E of macOS go to the start and the end of the line, as in
 * a text area or a code editor, where the core keymap takes them to those of
 * the textblock. Left to the browser, they would stop at a `<br>` and at a
 * newline in `<pre>` too.
 */
export const LineEdges = Extension.create({
  name: 'lineEdges',
  priority: 1000,

  addKeyboardShortcuts(): Record<string, KeyboardShortcutCommand> {
    if (!isMacOS() && !isiOS()) {
      return {};
    }
    const move = (side: -1 | 1) => () =>
      this.editor.commands.command(({ tr, dispatch }) => {
        const { $from, $to } = tr.selection;
        const pos = lineEdge(side < 0 ? $from : $to, side);
        if (pos === null) {
          return false;
        }
        if (dispatch) {
          tr.setSelection(TextSelection.create(tr.doc, pos)).scrollIntoView();
        }
        return true;
      });
    return {
      'Ctrl-a': move(-1),
      'Ctrl-e': move(1),
    };
  },
});
