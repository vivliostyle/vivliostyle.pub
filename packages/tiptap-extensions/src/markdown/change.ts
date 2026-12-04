import type { Node as ProseMirrorNode } from '@tiptap/pm/model';

import type { MarkdownParser, ParsedBody } from './parse';
import {
  type BlockTraits,
  type BodySnapshot,
  type ReadBlocks,
  readBlocks,
  type SnapshotBlock,
} from './snapshot';
import {
  type BodyLayout,
  MarkdownWriteError,
  type MarkdownWriter,
  type WriteStrategy,
} from './write';

/** How far the blocks kept around a change may reach to a blank line. */
const MAX_KEPT = 8;

const BLANK_LINE_RE = /\n[ \t]*\n/;
// `---` opening the body starts frontmatter when another such line follows.
const FENCE_START_RE = /^(?:[ \t]*\n)*---[ \t]*(?:\n|$)/;

/** The part written cannot be shown to read right without the rest. */
class WholeBodyNeeded extends Error {}

export interface ChangeContext {
  parser: MarkdownParser;
  writer: MarkdownWriter;
  traits: BlockTraits;
}

/**
 * The top-level children of a document and the blocks of a snapshot, paired
 * where a child is what a block was read as or written for.
 */
class Pairing {
  constructor(
    readonly doc: ProseMirrorNode,
    readonly blocks: readonly SnapshotBlock[],
  ) {}

  same(index: number, block: number): boolean {
    const node = this.doc.child(index);
    const { written, node: read } = this.blocks[block];
    // Only a document set up from another reading of the body has nodes
    // that are equal without being the same.
    if (node === written || node === read || node.eq(read)) {
      this.blocks[block].written = node;
      return true;
    }
    return false;
  }
}

/**
 * The blocks of the snapshot from `from` to `to` that changed into the
 * children of the document from `docFrom` to `docTo`.
 */
interface Change {
  from: number;
  to: number;
  docFrom: number;
  docTo: number;
  /** The children that changed, without those markdown has nothing of. */
  written: ProseMirrorNode[];
}

/**
 * The change with the blocks kept as they are around it, from `start` to
 * `end`, and from `docStart` to `docEnd` in the document.
 */
interface Surrounded extends Change {
  start: number;
  end: number;
  docStart: number;
  docEnd: number;
  /** The children that the blocks kept are, by block. */
  kept: Map<number, ProseMirrorNode>;
}

export function writtenChildren(
  writer: MarkdownWriter,
  doc: ProseMirrorNode,
  from: number,
  to: number,
): ProseMirrorNode[] {
  const children: ProseMirrorNode[] = [];
  for (let index = from; index < to; index++) {
    const child = doc.child(index);
    if (!writer.isUnwritten(child)) {
      children.push(child);
    }
  }
  return children;
}

function findChange(pairing: Pairing, writer: MarkdownWriter): Change {
  const { doc, blocks } = pairing;
  let docFrom = 0;
  let from = 0;
  while (docFrom < doc.childCount && from < blocks.length) {
    if (pairing.same(docFrom, from)) {
      from++;
    } else if (!writer.isUnwritten(doc.child(docFrom))) {
      break;
    }
    docFrom++;
  }
  let docTo = doc.childCount;
  let to = blocks.length;
  while (docTo > docFrom && to > from) {
    if (pairing.same(docTo - 1, to - 1)) {
      to--;
    } else if (!writer.isUnwritten(doc.child(docTo - 1))) {
      break;
    }
    docTo--;
  }
  return {
    from,
    to,
    docFrom,
    docTo,
    written: writtenChildren(writer, doc, docFrom, docTo),
  };
}

/**
 * Keeps the blocks next to the change, and further ones up to a blank line,
 * so that what is next to them outside does not change their reading.
 */
function surround(
  change: Change,
  pairing: Pairing,
  snapshot: BodySnapshot,
): Surrounded | null {
  const { doc, blocks } = pairing;
  const kept = new Map<number, ProseMirrorNode>();
  let start = change.from;
  let docStart = change.docFrom;
  while (
    start > 0 &&
    (start === change.from ||
      !BLANK_LINE_RE.test(snapshot.separator(start - 1)))
  ) {
    if (change.from - start >= MAX_KEPT) {
      return null;
    }
    start--;
    do {
      docStart--;
    } while (!pairing.same(docStart, start));
    kept.set(start, doc.child(docStart));
  }
  let end = change.to;
  let docEnd = change.docTo;
  while (
    end < blocks.length &&
    (end === change.to || !BLANK_LINE_RE.test(snapshot.separator(end - 1)))
  ) {
    if (end - change.to >= MAX_KEPT) {
      return null;
    }
    while (!pairing.same(docEnd, end)) {
      docEnd++;
    }
    kept.set(end, doc.child(docEnd));
    end++;
    docEnd++;
  }
  if (start === 0 && end === blocks.length) {
    return null;
  }
  return {
    ...change,
    start,
    end,
    docStart: start === 0 ? 0 : docStart,
    docEnd: end === blocks.length ? doc.childCount : docEnd,
    kept,
  };
}

/**
 * Whether the change puts a list next to a list, or an HTML block next to
 * a list or an HTML block, or takes such neighbours apart: they can be read
 * as one, which the blocks kept around the change do not show for blocks
 * further away.
 */
function changesRunsOn(
  surrounded: Surrounded,
  snapshot: BodySnapshot,
  writer: MarkdownWriter,
): boolean {
  const { from, to, start, end, kept } = surrounded;
  const runsOn = (sequence: readonly (readonly [number, ProseMirrorNode])[]) =>
    sequence.some(([side, node], index) => {
      const [previousSide, previous] = sequence[index - 1] ?? [];
      return (
        previous !== undefined &&
        (side === 0 || side !== previousSide) &&
        writer.runsOn(node) &&
        writer.runsOn(previous)
      );
    });
  const side = (index: number) => (index < from ? -1 : index >= to ? 1 : 0);
  const before: [number, ProseMirrorNode][] = [];
  for (let index = start; index < end; index++) {
    before.push([side(index), snapshot.blocks[index].node]);
  }
  const keptNodes = [...kept].sort(([a], [b]) => a - b);
  const after: [number, ProseMirrorNode][] = [
    ...keptNodes
      .filter(([index]) => index < from)
      .map(([, node]): [number, ProseMirrorNode] => [-1, node]),
    ...surrounded.written.map((node): [number, ProseMirrorNode] => [0, node]),
    ...keptNodes
      .filter(([index]) => index >= to)
      .map(([, node]): [number, ProseMirrorNode] => [1, node]),
  ];
  return runsOn(before) || runsOn(after);
}

/** Whether a block holds definitions, which other blocks can depend on. */
function holdsDefinitions(
  node: ProseMirrorNode,
  writer: MarkdownWriter,
): boolean {
  const defines = (child: ProseMirrorNode) =>
    child.type.name === 'footnoteDefinition' || writer.isDefinitionBlock(child);
  let found = defines(node);
  node.descendants((child) => {
    found ||= defines(child);
    return !found;
  });
  return found;
}

/** Whether two runs of blocks hold the same definitions. */
function sameDefinitions(
  a: readonly SnapshotBlock[],
  b: readonly SnapshotBlock[],
): boolean {
  const of = (blocks: readonly SnapshotBlock[]) =>
    JSON.stringify(
      blocks.flatMap((block) => [
        ...block.definitions.map(({ kind, text }) => [kind, text]),
        ...(block.definitionBlock ? [['block', block.node.textContent]] : []),
      ]),
    );
  return of(a) === of(b);
}

/**
 * Whether the blocks kept are written as they were, where they were, in
 * `markdown`, the part written from `start` to `end`.
 */
function keptInPlace(
  surrounded: Surrounded,
  snapshot: BodySnapshot,
  markdown: string,
  layout: BodyLayout,
): boolean {
  const { from, to, start, end } = surrounded;
  const { body } = snapshot;
  if (from > start) {
    const text = body.slice(
      start === 0 ? 0 : snapshot.start(start),
      snapshot.end(from - 1),
    );
    if (
      layout[from - start - 1]?.end !== text.length ||
      !markdown.startsWith(text)
    ) {
      return false;
    }
  }
  if (end > to) {
    const text = body.slice(
      snapshot.start(to),
      end === snapshot.blocks.length ? body.length : snapshot.end(end - 1),
    );
    if (
      layout[layout.length - (end - to)]?.start !==
        markdown.length - text.length ||
      !markdown.endsWith(text)
    ) {
      return false;
    }
  }
  return true;
}

export interface WrittenChange {
  markdown: string;
  strategy: WriteStrategy;
  /** The snapshot of `markdown`, when it differs from the one written against. */
  snapshot: BodySnapshot | null;
}

/**
 * Writes the blocks of `doc` that changed since `snapshot`, and reads back
 * only them and the blocks around them, which are kept as they are. The
 * rest of the body is kept, and reads as it did, since the reading of a
 * block depends only on what is next to it and on the definitions of the
 * document, which the change leaves as they were.
 *
 * Returns `null` where that cannot be shown: where the change touches a
 * definition or a list or an HTML block that could run on, or where the
 * blocks around it would have to be written anew.
 */
export function writeChange(
  { parser, writer, traits }: ChangeContext,
  doc: ProseMirrorNode,
  snapshot: BodySnapshot,
  bareStart: boolean,
): WrittenChange | null {
  if (!snapshot.incremental) {
    return null;
  }
  const pairing = new Pairing(doc, snapshot.blocks);
  const change = findChange(pairing, writer);
  if (change.from === change.to && change.written.length === 0) {
    return { markdown: snapshot.body, strategy: 'reused', snapshot: null };
  }
  if (
    snapshot.blocks
      .slice(change.from, change.to)
      .some((block) => block.definitions.length > 0) ||
    change.written.some((node) => holdsDefinitions(node, writer))
  ) {
    return null;
  }
  const surrounded = surround(change, pairing, snapshot);
  if (!surrounded || changesRunsOn(surrounded, snapshot, writer)) {
    return null;
  }
  const { start, end, docStart, docEnd } = surrounded;

  const children: ProseMirrorNode[] = [];
  for (let index = docStart; index < docEnd; index++) {
    children.push(doc.child(index));
  }
  const part = doc.type.create(doc.attrs, children);
  const reading: {
    last?: { body: string; parsed: ParsedBody; nodes: ProseMirrorNode[] };
  } = {};
  const check = (body: string, layout: BodyLayout) => {
    if (start === 0 && bareStart && FENCE_START_RE.test(body)) {
      throw new WholeBodyNeeded();
    }
    const definitions = snapshot.definitionsFor(body, start, end);
    const parsed = parser.parseBody(
      definitions ? `${body}\n\n${definitions}` : body,
    );
    const nodes: ProseMirrorNode[] = [];
    for (let index = 0; index < parsed.doc.childCount; index++) {
      const node = parsed.doc.child(index);
      const range = parsed.ranges.get(node);
      if (!range || (range.start < body.length && range.end > body.length)) {
        throw new WholeBodyNeeded();
      }
      if (range.start < body.length) {
        nodes.push(node);
      }
    }
    reading.last = { body, parsed, nodes };
    return writer.differences(
      { ...parsed, doc: doc.type.create(doc.attrs, nodes) },
      part,
      layout,
    );
  };
  let written: ReturnType<MarkdownWriter['writeBody']>;
  try {
    written = writer.writeBody(
      part,
      snapshot.part(start, end, surrounded.kept),
      snapshot.styles,
      {
        bareStart: start === 0 && bareStart,
        definitions: snapshot.topDefinitions,
        check,
      },
    );
  } catch (error) {
    if (
      error instanceof WholeBodyNeeded ||
      error instanceof MarkdownWriteError
    ) {
      return null;
    }
    throw error;
  }
  const { markdown, layout } = written;
  const read = reading.last;
  if (
    !read ||
    read.body !== markdown ||
    !keptInPlace(surrounded, snapshot, markdown, layout)
  ) {
    return null;
  }
  const blocks = readBlocks(read.parsed, read.nodes, traits, markdown.length);
  if (
    !blocks ||
    !sameDefinitions(snapshot.blocks.slice(start, end), blocks.blocks)
  ) {
    return null;
  }
  recordWritten(
    blocks,
    layout,
    writtenChildren(writer, part, 0, part.childCount),
  );

  const prefix = snapshot.body.slice(
    0,
    start === 0 ? 0 : snapshot.start(start),
  );
  const suffix =
    end === snapshot.blocks.length
      ? ''
      : snapshot.body.slice(snapshot.end(end - 1));
  const body = prefix + markdown + suffix;
  return {
    markdown: body,
    strategy: written.strategy,
    snapshot: snapshot.splice(start, end, body, {
      blocks: blocks.blocks,
      starts: blocks.starts.map((offset) => offset + prefix.length),
      ends: blocks.ends.map((offset) => offset + prefix.length),
    }),
  };
}

/**
 * Notes the node each block was written for, where one node was written as
 * one block, so that the next write finds the block unchanged at once.
 */
export function recordWritten(
  { blocks, starts, ends }: ReadBlocks,
  layout: BodyLayout,
  nodes: readonly ProseMirrorNode[],
): void {
  if (layout.length !== nodes.length) {
    return;
  }
  let index = 0;
  layout.forEach((written, at) => {
    while (index < blocks.length && starts[index] < written.start) {
      index++;
    }
    if (starts[index] === written.start && ends[index] === written.end) {
      blocks[index].written = nodes[at];
    }
  });
}
