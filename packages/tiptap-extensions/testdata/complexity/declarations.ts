import type { ComplexityDeclaration, Failure } from '../../testing/complexity';
import type { WorkCounts } from '../../testing/work-counters';
import { documentLength, editSize, headingCount } from './fixtures';
import { keystroke, load, pasteContent, save } from './operations';

const SEARCHED_CHILDREN =
  'to find the decorations of each top-level node it renders, the view goes through the top-level nodes with decorations in them, such as inline boundaries, highlighted code and footnote numbers, from the first';
const READ_BACK = 'the read-back check parses the whole document again';
const PASTE_REBUILDS =
  'pasted footnotes, list items and code blocks make their plugins decorate the whole document anew, and pasted headings make the ids of all headings anew';

/**
 * How the work of each operation may grow along each axis. A size of the
 * edit is a typed character for typing, and a unit of content for pasting
 * and for saving after a paste.
 */
export const declarations: (ComplexityDeclaration & {
  fails?: Partial<Record<keyof WorkCounts | 'time', Failure>>;
})[] = [
  {
    operation: load,
    axis: documentLength,
    order: 'O(n)',
    fails: { searchedChildren: { now: 'O(n²)', reason: SEARCHED_CHILDREN } },
  },
  { operation: load, axis: headingCount, order: 'O(n)' },
  {
    operation: keystroke,
    axis: documentLength,
    order: 'O(1)',
    fails: {
      visitedNodes: {
        now: 'O(n)',
        reason:
          'code block highlighting looks for code blocks in the whole document on every change',
      },
      searchedChildren: { now: 'O(n²)', reason: SEARCHED_CHILDREN },
      time: {
        now: 'O(n)',
        reason:
          'plugins walk the whole document, and Yjs and the view go through every top-level node',
      },
    },
  },
  { operation: keystroke, axis: editSize, order: 'O(n)' },
  { operation: keystroke, axis: headingCount, order: 'O(1)' },
  {
    operation: save,
    axis: documentLength,
    order: 'O(1)',
    fails: {
      parsedCharacters: { now: 'O(n)', reason: READ_BACK },
      visitedNodes: {
        now: 'O(n)',
        reason:
          'writing and checking go through every top-level block, also those that did not change',
      },
      time: { now: 'O(n)', reason: READ_BACK },
    },
  },
  { operation: save, axis: editSize, order: 'O(n)' },
  { operation: save, axis: headingCount, order: 'O(1)' },
  {
    operation: pasteContent,
    axis: documentLength,
    order: 'O(1)',
    fails: {
      visitedNodes: { now: 'O(n)', reason: PASTE_REBUILDS },
      createdDecorations: { now: 'O(n)', reason: PASTE_REBUILDS },
      searchedDecorations: {
        now: 'O(n)',
        reason:
          'a pasted footnote renumbers the footnotes after it, so the view renders the paragraphs that have them anew',
      },
      searchedChildren: { now: 'O(n²)', reason: SEARCHED_CHILDREN },
      time: {
        now: 'O(n)',
        reason: `${PASTE_REBUILDS}, and Yjs and the view go through every top-level node`,
      },
    },
  },
  { operation: pasteContent, axis: editSize, order: 'O(n)' },
  { operation: pasteContent, axis: headingCount, order: 'O(1)' },
];
