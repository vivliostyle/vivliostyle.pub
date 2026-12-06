import { type CommandProps, type Editor, Extension } from '@tiptap/core';
import {
  Fragment,
  type NodeRange,
  type Node as ProseMirrorNode,
  Slice,
} from '@tiptap/pm/model';
import { type EditorState, Plugin, PluginKey } from '@tiptap/pm/state';
import { liftTarget, ReplaceAroundStep } from '@tiptap/pm/transform';

import { hasDocumentNotation } from './markdown/extension';
import { sectionEnds } from './markdown/notations/vfm/headings';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    tabStructure: {
      /** Makes the selected headings a level deeper, as h2 to h3. */
      demoteHeadings: () => ReturnType;
      /** Makes the selected headings a level higher, as h3 to h2. */
      promoteHeadings: () => ReturnType;
      /**
       * Moves the selected blocks into the list or quote right before them,
       * at the end of the list's last item.
       */
      sinkBlocks: () => ReturnType;
      /** Moves the selected blocks out of the quote or list item they are in. */
      liftBlocks: () => ReturnType;
    };
  }
}

const MAX_HEADING_LEVEL = 6;

interface Found {
  node: ProseMirrorNode;
  pos: number;
}

/** The headings the selection is in, as long as it is in nothing else. */
function selectedHeadings(state: EditorState): Found[] | null {
  const { from, to } = state.selection;
  const headings: Found[] = [];
  let other = false;
  state.doc.nodesBetween(from, to, (node, pos) => {
    if (!node.isTextblock) {
      return true;
    }
    if (node.type.name === 'heading') {
      headings.push({ node, pos });
    } else {
      other = true;
    }
    return false;
  });
  return other || headings.length === 0 ? null : headings;
}

function hashesOf(closing: string): number {
  return closing.match(/#+/)?.[0].length ?? 0;
}

/**
 * The closing sequence at the new level: VFM opens no section for a heading
 * whose closing sequence is as long as its level, which the heading keeps.
 */
function closingAtLevel(closing: unknown, from: number, to: number): unknown {
  if (typeof closing !== 'string') {
    return closing;
  }
  const hashes = hashesOf(closing);
  const opensSection = hashes < from;
  if (opensSection === hashes < to) {
    return closing;
  }
  const count = opensSection ? to - 1 : to;
  return count > 0 ? closing.replace(/#+/, '#'.repeat(count)) : null;
}

function changeHeadingLevels(by: 1 | -1) {
  return () =>
    ({ state, tr, dispatch, editor }: CommandProps) => {
      const headings = selectedHeadings(state);
      if (!headings || !hasDocumentNotation(editor, 'heading')) {
        return false;
      }
      const levels = new Map<ProseMirrorNode, number>();
      for (const { node } of headings) {
        const level = (Number(node.attrs.level) || 1) + by;
        if (level < 1 || level > MAX_HEADING_LEVEL) {
          return false;
        }
        levels.set(node, level);
      }
      if (dispatch) {
        for (const { node, pos } of headings) {
          const level = levels.get(node) ?? 1;
          tr.setNodeMarkup(pos, undefined, {
            ...node.attrs,
            level,
            closingSequence: closingAtLevel(
              node.attrs.closingSequence,
              level - by,
              level,
            ),
          });
        }
        // A line of hashes ends the section of its level, so the one that
        // ended a heading's section goes along with the heading.
        for (const [pos, ended] of sectionEnds(state.doc)) {
          const level = ended && levels.get(ended);
          const end = level && state.doc.nodeAt(pos);
          if (end) {
            tr.setNodeMarkup(pos, undefined, { ...end.attrs, level });
          }
        }
      }
      return true;
    };
}

function selectedRange(state: EditorState): NodeRange | null {
  const { $from, $to } = state.selection;
  return $from.blockRange($to);
}

function isList(node: ProseMirrorNode): boolean {
  return node.firstChild?.type.name === 'listItem';
}

/**
 * Whether the selection takes whole list items, which move as items do, by
 * taking the first block of one: the blocks after it are the item's own.
 */
function selectsItems(range: NodeRange): boolean {
  return (
    isList(range.parent) ||
    (range.parent.type.name === 'listItem' && range.startIndex === 0)
  );
}

const sinkBlocks =
  () =>
  ({ state, tr, dispatch, editor }: CommandProps) => {
    const range = selectedRange(state);
    if (!range || range.startIndex === 0 || selectsItems(range)) {
      return false;
    }
    const before = range.parent.child(range.startIndex - 1);
    const inList = isList(before);
    const container = inList ? before.lastChild : before;
    if (
      !container ||
      !(inList || before.type.name === 'blockquote') ||
      !hasDocumentNotation(editor, inList ? 'list' : 'blockquote')
    ) {
      return false;
    }
    const blocks = state.doc.slice(range.start, range.end).content;
    if (!container.type.validContent(container.content.append(blocks))) {
      return false;
    }
    if (dispatch) {
      // Takes the ends of the containers before the blocks over them.
      const depth = inList ? 2 : 1;
      const ends = inList
        ? Fragment.from(before.copy(Fragment.from(container.copy())))
        : Fragment.from(before.copy());
      tr.step(
        new ReplaceAroundStep(
          range.start - depth,
          range.end,
          range.start,
          range.end,
          new Slice(ends, depth, 0),
          0,
          true,
        ),
      );
    }
    return true;
  };

const liftBlocks =
  () =>
  ({ state, tr, dispatch, editor }: CommandProps) => {
    const range = selectedRange(state);
    if (!range || selectsItems(range)) {
      return false;
    }
    const notation = (
      { blockquote: 'blockquote', listItem: 'list' } as Record<string, string>
    )[range.parent.type.name];
    if (!notation || !hasDocumentNotation(editor, notation)) {
      return false;
    }
    const target = liftTarget(range);
    if (target === null) {
      return false;
    }
    if (dispatch) {
      tr.lift(range, target);
    }
    return true;
  };

function structureTab(editor: Editor, shift: boolean): void {
  const { state, commands } = editor;
  if (selectedHeadings(state)) {
    if (shift) {
      commands.promoteHeadings();
    } else {
      commands.demoteHeadings();
    }
    return;
  }
  const range = selectedRange(state);
  if (range && selectsItems(range)) {
    if (hasDocumentNotation(editor, 'list')) {
      if (shift) {
        commands.liftListItem('listItem');
      } else {
        commands.sinkListItem('listItem');
      }
    }
    return;
  }
  if (shift) {
    commands.liftBlocks();
  } else {
    commands.sinkBlocks();
  }
}

/**
 * Makes Tab and Shift-Tab change the structure of the document wherever the
 * selection is: the level of headings, the depth of list items, and whether
 * other blocks are in the list or quote before them. Tab is taken even where
 * nothing changes, so that it never moves focus out of the editor by
 * surprise.
 */
export const TabStructure = Extension.create({
  name: 'tabStructure',

  // Below the default, so that a menu open in the editor takes Tab first.
  priority: 50,

  addCommands() {
    return {
      demoteHeadings: changeHeadingLevels(1),
      promoteHeadings: changeHeadingLevels(-1),
      sinkBlocks,
      liftBlocks,
    };
  },

  addProseMirrorPlugins() {
    const { editor } = this;
    return [
      new Plugin({
        key: new PluginKey('tabStructure'),
        props: {
          handleKeyDown(view, event) {
            if (
              event.key !== 'Tab' ||
              event.altKey ||
              event.ctrlKey ||
              event.metaKey ||
              view.composing ||
              event.isComposing ||
              event.keyCode === 229
            ) {
              return false;
            }
            // Indenting code is the code block's.
            if (view.state.selection.$from.parent.type.spec.code) {
              return false;
            }
            structureTab(editor, event.shiftKey);
            return true;
          },
        },
      }),
    ];
  },
});
