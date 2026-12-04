import { Fragment } from '@tiptap/pm/model';
import { Decoration } from '@tiptap/pm/view';

import { MarkdownParser } from '../src/markdown/parse';
import type { Measure } from './complexity';

/**
 * Work the editor does that grows with what it looks at, counted by
 * wrapping the methods it goes through from outside, so that the code
 * under test has no hooks of its own. Unlike time, the counts do not
 * depend on the machine or on what else runs.
 */
export interface WorkCounts {
  /** Characters of markdown parsed. */
  parsedCharacters: number;
  /** Nodes handed to callbacks walking a fragment: `descendants`, `nodesBetween`, `forEach`. */
  visitedNodes: number;
  /** Decorations made with `Decoration.widget`, `inline` or `node`. */
  createdDecorations: number;
  /** Decorations moved through a mapping, which a set does for those on the nodes a change is inside of. */
  mappedDecorations: number;
}

export const WORK_METRICS: readonly (keyof WorkCounts)[] = [
  'parsedCharacters',
  'visitedNodes',
  'createdDecorations',
  'mappedDecorations',
];

let counts: WorkCounts | null = null;
let installed = false;

type Callback = (...args: never[]) => unknown;

function installWorkCounters(): void {
  if (installed) {
    return;
  }
  installed = true;

  const parseBody = MarkdownParser.prototype.parseBody;
  MarkdownParser.prototype.parseBody = function (body) {
    if (counts) {
      counts.parsedCharacters += body.length;
    }
    return parseBody.call(this, body);
  };

  // `nodesBetween` passes its callback on to the fragments it descends
  // into, so a callback that already counts is passed on as it is.
  const counting = new WeakSet<Callback>();
  const countVisits = <F extends Callback>(callback: F): F => {
    if (!counts || counting.has(callback)) {
      return callback;
    }
    const counted = ((...args: Parameters<F>) => {
      if (counts) {
        counts.visitedNodes++;
      }
      return callback(...args);
    }) as F;
    counting.add(counted);
    return counted;
  };
  const nodesBetween = Fragment.prototype.nodesBetween;
  Fragment.prototype.nodesBetween = function (from, to, f, nodeStart, parent) {
    return nodesBetween.call(this, from, to, countVisits(f), nodeStart, parent);
  };
  const forEach = Fragment.prototype.forEach;
  Fragment.prototype.forEach = function (f) {
    return forEach.call(this, countVisits(f));
  };

  for (const kind of ['widget', 'inline', 'node'] as const) {
    const create = Decoration[kind] as (...args: unknown[]) => Decoration;
    Object.defineProperty(Decoration, kind, {
      value(...args: unknown[]) {
        if (counts) {
          counts.createdDecorations++;
        }
        return create.apply(this, args);
      },
    });
  }
  const prototype = Decoration.prototype as unknown as {
    map: (...args: unknown[]) => unknown;
  };
  const map = prototype.map;
  prototype.map = function (...args) {
    if (counts) {
      counts.mappedDecorations++;
    }
    return map.apply(this, args);
  };
}

/** Counts the work `fn` does, and nothing else. */
export async function countWork(
  fn: () => void | Promise<void>,
): Promise<WorkCounts> {
  installWorkCounters();
  if (counts) {
    throw new Error('Work is being counted already');
  }
  const counted: WorkCounts = {
    parsedCharacters: 0,
    visitedNodes: 0,
    createdDecorations: 0,
    mappedDecorations: 0,
  };
  counts = counted;
  try {
    await fn();
  } finally {
    counts = null;
  }
  return counted;
}

/** Counts the work of one run of a session. */
export const measureWork: Measure = async (session) => {
  await session.prepare?.();
  return { ...(await countWork(() => session.run())) };
};
