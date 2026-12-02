import type { ComplexityDeclaration } from '../../testing/complexity';
import type { WorkCounts } from '../../testing/work-counters';
import { documentLength, editSize, headingCount } from './fixtures';
import { keystroke, load, pasteContent, save } from './operations';

const MAPPED_TOP_LEVEL =
  'every decoration on a top-level node, such as the id of each heading, is mapped through every change';
const READ_BACK = 'the read-back check parses the whole document again';
const PASTE_REBUILDS =
  'pasted headings, footnotes, list items and code blocks make their plugins decorate the whole document anew';

/**
 * How the work of each operation may grow along each axis. A size of the
 * edit is a typed character for typing, and a unit of content for pasting
 * and for saving after a paste.
 */
export const declarations: (ComplexityDeclaration & {
  fails?: Partial<Record<keyof WorkCounts | 'time', string>>;
})[] = [
  { operation: load, axis: documentLength, order: 'O(n)' },
  { operation: load, axis: headingCount, order: 'O(n)' },
  {
    operation: keystroke,
    axis: documentLength,
    order: 'O(1)',
    fails: {
      visitedNodes:
        'code block highlighting looks for code blocks in the whole document on every change',
      mappedDecorations: MAPPED_TOP_LEVEL,
      time: 'plugins walk the whole document, decorations on every top-level node are mapped, and Yjs and the view go through every top-level node',
    },
  },
  { operation: keystroke, axis: editSize, order: 'O(n)' },
  {
    operation: keystroke,
    axis: headingCount,
    order: 'O(1)',
    fails: { mappedDecorations: MAPPED_TOP_LEVEL },
  },
  {
    operation: save,
    axis: documentLength,
    order: 'O(1)',
    fails: {
      parsedCharacters: READ_BACK,
      visitedNodes:
        'writing and checking go through every top-level block, also those that did not change',
      time: READ_BACK,
    },
  },
  { operation: save, axis: editSize, order: 'O(n)' },
  { operation: save, axis: headingCount, order: 'O(1)' },
  {
    operation: pasteContent,
    axis: documentLength,
    order: 'O(1)',
    fails: {
      visitedNodes: PASTE_REBUILDS,
      createdDecorations: PASTE_REBUILDS,
      time: `${PASTE_REBUILDS}, and Yjs and the view go through every top-level node`,
    },
  },
  { operation: pasteContent, axis: editSize, order: 'O(n)' },
  {
    operation: pasteContent,
    axis: headingCount,
    order: 'O(1)',
    fails: {
      createdDecorations: 'a pasted heading makes the ids of all headings anew',
    },
  },
];
