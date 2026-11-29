import {
  callOrReturn,
  Extension,
  getExtensionField,
  type ParentConfig,
} from '@tiptap/core';
import { selectNodeBackward, selectNodeForward } from '@tiptap/pm/commands';
import { GapCursor } from '@tiptap/pm/gapcursor';
import { keydownHandler } from '@tiptap/pm/keymap';
import {
  Fragment,
  type Node as ProseMirrorNode,
  type ResolvedPos,
  Slice,
} from '@tiptap/pm/model';
import {
  type Command,
  NodeSelection,
  Plugin,
  PluginKey,
  Selection,
  type SelectionBookmark,
  TextSelection,
} from '@tiptap/pm/state';
import {
  type Mappable,
  ReplaceAroundStep,
  Transform,
} from '@tiptap/pm/transform';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

declare module '@tiptap/core' {
  interface NodeConfig<Options, Storage> {
    /**
     * Whether the outside edges of the node are closed to the caret, as those
     * of an image are, though it holds text: next to a block as closed, it
     * has a gap cursor beside it.
     */
    gapsBeside?:
      | boolean
      | ((this: {
          name: string;
          options: Options;
          storage: Storage;
          parent: ParentConfig<NodeConfig<Options>>['gapsBeside'];
        }) => boolean);
  }
}

type Direction = -1 | 1;

// A textblock of code, as of raw markdown, is closed as an image is: Enter
// there adds a line to it, so a paragraph next to it can only start at a gap.
function isClosed(node: ProseMirrorNode): boolean {
  return (
    node.isAtom ||
    (node.childCount === 0 && !node.inlineContent) ||
    (node.isTextblock && Boolean(node.type.spec.code))
  );
}

// The edge of a container is closed, unlike in prosemirror-gapcursor, which
// looks past it: a gap inside the container is not the one outside it.
function isClosedOn($pos: ResolvedPos, dir: Direction): boolean {
  let node = dir < 0 ? $pos.nodeBefore : $pos.nodeAfter;
  if (node?.type.spec.gapsBeside) {
    return true;
  }
  while (node && !isClosed(node)) {
    if (node.inlineContent) {
      return false;
    }
    node = dir < 0 ? node.lastChild : node.firstChild;
  }
  return true;
}

/**
 * Whether a gap cursor can be at `$pos`: between blocks where a paragraph
 * could go, with no textblock on either side to put the caret in instead.
 */
function isGapAllowed($pos: ResolvedPos): boolean {
  const { parent } = $pos;
  return (
    !parent.isTextblock &&
    Boolean(parent.contentMatchAt($pos.index()).defaultType?.isTextblock) &&
    isClosedOn($pos, -1) &&
    isClosedOn($pos, 1)
  );
}

function gapOrNear($pos: ResolvedPos): Selection {
  return isGapAllowed($pos) ? new PubGapCursor($pos) : Selection.near($pos);
}

class GapBookmark implements SelectionBookmark {
  constructor(readonly pos: number) {}

  map(mapping: Mappable): GapBookmark {
    return new GapBookmark(mapping.map(this.pos));
  }

  resolve(doc: ProseMirrorNode): Selection {
    return gapOrNear(doc.resolve(this.pos));
  }
}

/** A gap cursor that stays only where `isGapAllowed` allows it. */
class PubGapCursor extends GapCursor {
  override map(doc: ProseMirrorNode, mapping: Mappable): Selection {
    return gapOrNear(doc.resolve(mapping.map(this.head)));
  }

  override getBookmark(): SelectionBookmark {
    return new GapBookmark(this.head);
  }
}

// The first gap from `$start` on, before the next textblock or selectable
// atom, which the view moves the caret into or selects itself.
function findGap(
  $start: ResolvedPos,
  dir: Direction,
  mustMove: boolean,
): ResolvedPos | null {
  if (!mustMove && isGapAllowed($start)) {
    return $start;
  }
  let $pos = $start;
  for (;;) {
    const next = dir < 0 ? $pos.nodeBefore : $pos.nodeAfter;
    let pos: number;
    if (!next) {
      if ($pos.depth === 0) {
        return null;
      }
      pos = dir < 0 ? $pos.before() : $pos.after();
    } else if (next.isTextblock) {
      return null;
    } else if (next.isAtom || next.childCount === 0) {
      if (NodeSelection.isSelectable(next)) {
        return null;
      }
      pos = $pos.pos + dir * next.nodeSize;
    } else {
      pos = $pos.pos + dir;
    }
    $pos = $pos.doc.resolve(pos);
    if (isGapAllowed($pos)) {
      return $pos;
    }
  }
}

function arrow(
  dir: Direction,
  side: 'left' | 'right' | 'up' | 'down',
): Command {
  return (state, dispatch, view) => {
    const { selection } = state;
    let $start = dir > 0 ? selection.$to : selection.$from;
    let mustMove = selection.empty;
    if (selection instanceof TextSelection) {
      if ($start.depth === 0 || !view?.endOfTextblock(side)) {
        return false;
      }
      mustMove = false;
      $start = state.doc.resolve(dir > 0 ? $start.after() : $start.before());
    }
    const $found = findGap($start, dir, mustMove);
    if (!$found) {
      return false;
    }
    dispatch?.(state.tr.setSelection(new PubGapCursor($found)));
    return true;
  };
}

/**
 * What Backspace (or Delete, forward) takes from a gap: the block on that
 * side, looking into the containers that end there rather than taking them
 * whole, and past the edge of the container the gap is in. A closed block is
 * selected, and the caret goes into a textblock.
 */
function selectionBesideGap(
  $gap: ResolvedPos,
  dir: Direction,
): Selection | null {
  let $pos = $gap;
  let node = dir < 0 ? $pos.nodeBefore : $pos.nodeAfter;
  while (!node) {
    if ($pos.depth === 0) {
      return null;
    }
    $pos = $pos.doc.resolve(dir < 0 ? $pos.before() : $pos.after());
    node = dir < 0 ? $pos.nodeBefore : $pos.nodeAfter;
  }
  // The edge of `node` on the side of the gap.
  let edge = $pos.pos;
  for (;;) {
    if (node.isTextblock) {
      return TextSelection.create($pos.doc, edge + dir);
    }
    const inner: ProseMirrorNode | null =
      dir < 0 ? node.lastChild : node.firstChild;
    if (isClosed(node) || !inner) {
      const from = dir < 0 ? edge - node.nodeSize : edge;
      return NodeSelection.isSelectable(node)
        ? NodeSelection.create($pos.doc, from)
        : null;
    }
    node = inner;
    edge += dir;
  }
}

function selectBesideGap(dir: Direction): Command {
  const fallback = dir < 0 ? selectNodeBackward : selectNodeForward;
  // Without the view, as @tiptap/core calls them: a headless editor has none
  // to measure the text by.
  return (state, dispatch) => {
    const { selection } = state;
    if (!(selection instanceof GapCursor)) {
      return fallback(state, dispatch);
    }
    const found = selectionBesideGap(selection.$head, dir);
    if (!found) {
      return false;
    }
    dispatch?.(state.tr.setSelection(found));
    return true;
  };
}

function cutBefore($pos: ResolvedPos): ResolvedPos | null {
  if ($pos.parentOffset > 0) {
    return null;
  }
  for (let depth = $pos.depth - 1; depth >= 0; depth--) {
    if ($pos.index(depth) > 0) {
      return $pos.doc.resolve($pos.before(depth + 1));
    }
    if ($pos.node(depth).type.spec.isolating) {
      break;
    }
  }
  return null;
}

function cutAfter($pos: ResolvedPos): ResolvedPos | null {
  if ($pos.parentOffset < $pos.parent.content.size) {
    return null;
  }
  for (let depth = $pos.depth - 1; depth >= 0; depth--) {
    if ($pos.index(depth) < $pos.node(depth).childCount - 1) {
      return $pos.doc.resolve($pos.after(depth + 1));
    }
    if ($pos.node(depth).type.spec.isolating) {
      break;
    }
  }
  return null;
}

/**
 * Backspace or Delete at the boundary between a block with gaps beside it
 * and the block after, which ProseMirror's joinBackward and joinForward would
 * move into the first. An empty paragraph there gives way to the gap. Other
 * blocks are moved, but the block after them is not then joined to the
 * first, as two lists would be: it was apart from it, past the gap.
 */
function deleteBesideGap(dir: Direction): Command {
  return (state, dispatch) => {
    const { selection } = state;
    if (!(selection instanceof TextSelection) || !selection.$cursor) {
      return false;
    }
    const $cut =
      dir < 0 ? cutBefore(selection.$cursor) : cutAfter(selection.$cursor);
    const before = $cut?.nodeBefore;
    const after = $cut?.nodeAfter;
    if (
      !$cut ||
      !before?.type.spec.gapsBeside ||
      !after ||
      !$cut.parent.canReplace($cut.index(), $cut.index() + 1)
    ) {
      return false;
    }
    const end = $cut.pos + after.nodeSize;
    const isGapFiller =
      after.content.size === 0 &&
      after.type === $cut.parent.contentMatchAt($cut.index()).defaultType;
    // The state @tiptap/core gives a command shares its transaction with
    // the rest of the chain, so it is changed only to dispatch it.
    if (
      isGapFiller &&
      isGapAllowed(
        new Transform(state.doc).delete($cut.pos, end).doc.resolve($cut.pos),
      )
    ) {
      if (dispatch) {
        const tr = state.tr.delete($cut.pos, end);
        if (dir < 0) {
          tr.setSelection(new PubGapCursor(tr.doc.resolve($cut.pos)));
        }
        dispatch(tr.scrollIntoView());
      }
      return true;
    }
    if (
      $cut.parent.maybeChild($cut.index() + 1)?.type !== before.type ||
      !before.canReplace(
        before.childCount,
        before.childCount,
        Fragment.from(after),
      )
    ) {
      return false;
    }
    dispatch?.(
      state.tr
        .step(
          new ReplaceAroundStep(
            $cut.pos - 1,
            end,
            $cut.pos,
            end,
            new Slice(Fragment.from(before.copy()), 1, 0),
            0,
            true,
          ),
        )
        .scrollIntoView(),
    );
    return true;
  };
}

/**
 * Gap cursors as prosemirror-gapcursor draws and moves them, but allowed
 * where `isGapAllowed` allows them.
 */
export const PubGapcursor = Extension.create({
  name: 'gapCursor',

  extendNodeSchema(extension) {
    return {
      gapsBeside:
        callOrReturn(
          getExtensionField(extension, 'gapsBeside', {
            name: extension.name,
            options: extension.options,
            storage: extension.storage,
          }),
        ) ?? false,
    };
  },

  addKeyboardShortcuts() {
    const remove = (dir: Direction) => () =>
      this.editor.commands.first(({ commands }) => [
        // As the core keymap would, which only gets the key after this.
        () => commands.undoInputRule(),
        () =>
          commands.command(({ state, dispatch }) =>
            deleteBesideGap(dir)(state, dispatch),
          ),
      ]);
    return {
      Backspace: remove(-1),
      Delete: remove(1),
    };
  },

  addCommands() {
    return {
      selectNodeBackward:
        () =>
        ({ state, dispatch }) =>
          selectBesideGap(-1)(state, dispatch),
      selectNodeForward:
        () =>
        ({ state, dispatch }) =>
          selectBesideGap(1)(state, dispatch),
    };
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('gapCursor'),
        props: {
          decorations: (state) => {
            const { selection } = state;
            if (!(selection instanceof GapCursor)) {
              return null;
            }
            const widget = Decoration.widget(
              selection.head,
              () => {
                const element = document.createElement('div');
                element.className = 'ProseMirror-gapcursor';
                return element;
              },
              { key: 'gapcursor' },
            );
            return DecorationSet.create(state.doc, [widget]);
          },
          createSelectionBetween: (_view, $anchor, $head) =>
            $anchor.pos === $head.pos && isGapAllowed($head)
              ? new PubGapCursor($head)
              : null,
          handleClick: (view, pos, event) => {
            const $pos = view.state.doc.resolve(pos);
            if (!view.editable || !isGapAllowed($pos)) {
              return false;
            }
            const at = view.posAtCoords({
              left: event.clientX,
              top: event.clientY,
            });
            const clicked =
              at && at.inside > -1 && view.state.doc.nodeAt(at.inside);
            if (clicked && NodeSelection.isSelectable(clicked)) {
              return false;
            }
            view.dispatch(view.state.tr.setSelection(new PubGapCursor($pos)));
            return true;
          },
          handleKeyDown: keydownHandler({
            ArrowLeft: arrow(-1, 'left'),
            ArrowRight: arrow(1, 'right'),
            ArrowUp: arrow(-1, 'up'),
            ArrowDown: arrow(1, 'down'),
          }),
          handleDOMEvents: {
            // The browser ends a composition once the view moves the DOM
            // selection to where a gap has nothing to type into, so the
            // composition gets a paragraph to go into first.
            beforeinput: (view, event) => {
              const { selection } = view.state;
              if (
                event.inputType !== 'insertCompositionText' ||
                !(selection instanceof GapCursor)
              ) {
                return false;
              }
              const { $head } = selection;
              const type = $head.parent.contentMatchAt(
                $head.index(),
              ).defaultType;
              if (!type?.isTextblock) {
                return false;
              }
              const tr = view.state.tr.insert($head.pos, type.create());
              view.dispatch(
                tr.setSelection(TextSelection.create(tr.doc, $head.pos + 1)),
              );
              return false;
            },
          },
        },
      }),
    ];
  },
});
