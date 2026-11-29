import { Extension } from '@tiptap/core';
import { selectNodeBackward, selectNodeForward } from '@tiptap/pm/commands';
import { GapCursor } from '@tiptap/pm/gapcursor';
import { keydownHandler } from '@tiptap/pm/keymap';
import type { Node as ProseMirrorNode, ResolvedPos } from '@tiptap/pm/model';
import {
  type Command,
  NodeSelection,
  Plugin,
  PluginKey,
  Selection,
  type SelectionBookmark,
  TextSelection,
} from '@tiptap/pm/state';
import type { Mappable } from '@tiptap/pm/transform';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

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

/**
 * Gap cursors as prosemirror-gapcursor draws and moves them, but allowed
 * where `isGapAllowed` allows them.
 */
export const PubGapcursor = Extension.create({
  name: 'gapCursor',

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
