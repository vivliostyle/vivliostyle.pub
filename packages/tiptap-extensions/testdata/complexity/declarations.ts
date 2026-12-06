import type { ComplexityDeclaration, Failure } from '../../testing/complexity';
import type { WorkCounts } from '../../testing/work-counters';
import { documentLength, editSize, headingCount } from './fixtures';
import {
  keystroke,
  load,
  pasteContent,
  save,
  saveAfterDot,
  saveTrailingSpace,
} from './operations';

const SEARCHED_CHILDREN =
  'to find the decorations of each top-level node it renders, the view goes through the top-level nodes with decorations in them, such as inline boundaries, highlighted code and footnote numbers, from the first';
const PASTE_REBUILDS =
  'pasted footnotes and list items make their plugins decorate the whole document anew, and pasted headings make the ids of all headings anew';
const TOP_LEVEL_WALKS = 'Yjs and the view go through every top-level node';
const PASTE_TIME = `${PASTE_REBUILDS}, and ${TOP_LEVEL_WALKS}`;

/** The times `@v/viola` checks the declarations by in the browser. */
type BrowserTime = 'nextPaint' | 'longestTask';

/**
 * How the work of each operation may grow along each axis. A size of the
 * edit is a typed character for typing, and a unit of content for pasting
 * and for saving after a paste.
 */
export const declarations: (ComplexityDeclaration & {
  fails?: Partial<Record<keyof WorkCounts | 'time' | BrowserTime, Failure>>;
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
      searchedChildren: { now: 'O(n²)', reason: SEARCHED_CHILDREN },
      time: { now: 'O(n)', reason: TOP_LEVEL_WALKS },
      nextPaint: { now: 'O(n)', reason: TOP_LEVEL_WALKS },
    },
  },
  { operation: keystroke, axis: editSize, order: 'O(n)' },
  { operation: keystroke, axis: headingCount, order: 'O(1)' },
  {
    operation: save,
    axis: documentLength,
    order: 'O(1)',
  },
  { operation: save, axis: editSize, order: 'O(n)' },
  { operation: saveTrailingSpace, axis: documentLength, order: 'O(1)' },
  { operation: saveAfterDot, axis: documentLength, order: 'O(1)' },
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
      time: { now: 'O(n)', reason: PASTE_TIME },
      nextPaint: { now: 'O(n)', reason: PASTE_TIME },
    },
  },
  { operation: pasteContent, axis: editSize, order: 'O(n)' },
  { operation: pasteContent, axis: headingCount, order: 'O(1)' },
];
