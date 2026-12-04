import type { Node as ProseMirrorNode } from '@tiptap/pm/model';

import {
  type BaseDocument,
  type BaseNode,
  baseDocumentOf,
  baseNodeOf,
} from './base';
import {
  type ParsedBody,
  type SourceDefinition,
  type StyleUse,
  stylesOf,
} from './parse';

/** A top-level block of a body, as it was read. */
export interface SnapshotBlock {
  readonly node: ProseMirrorNode;
  /** The reading it comes from, which the source of its content is in. */
  readonly parsed: ParsedBody;
  readonly styleUses: readonly StyleUse[];
  readonly definitions: readonly SourceDefinition[];
  /** See `BlockTraits`. */
  readonly runsOn: boolean;
  readonly definitionBlock: boolean;
  /**
   * The node of a document its source was last written for, which the
   * source was read back as holding.
   */
  written: ProseMirrorNode | null;
}

/** What the writer knows of a top-level block. */
export interface BlockTraits {
  isUnwritten(node: ProseMirrorNode): boolean;
  /** Whether it can run on into a neighbour, as a list into a list. */
  runsOn(node: ProseMirrorNode): boolean;
  /** Whether it is read as link reference definitions. */
  isDefinitionBlock(node: ProseMirrorNode): boolean;
}

/** Top-level blocks read in one parse, with where they are in its body. */
export interface ReadBlocks {
  blocks: SnapshotBlock[];
  starts: number[];
  ends: number[];
}

/**
 * The blocks of `nodes`, top-level nodes of `parsed`, or `null` when they
 * do not account for the whole of `parsed.body` before `limit`: a node
 * without a source range, an empty paragraph, or a style or definition in
 * no block.
 */
export function readBlocks(
  parsed: ParsedBody,
  nodes: readonly ProseMirrorNode[],
  traits: BlockTraits,
  limit = parsed.body.length,
): ReadBlocks | null {
  const starts: number[] = [];
  const ends: number[] = [];
  for (const node of nodes) {
    const range = parsed.ranges.get(node);
    if (!range || traits.isUnwritten(node)) {
      return null;
    }
    starts.push(range.start);
    ends.push(range.end);
  }
  const owner = (offset: number) => {
    let low = 0;
    let high = starts.length - 1;
    while (low <= high) {
      const mid = (low + high) >> 1;
      if (offset < starts[mid]) {
        high = mid - 1;
      } else if (offset >= ends[mid]) {
        low = mid + 1;
      } else {
        return mid;
      }
    }
    return -1;
  };
  const uses: StyleUse[][] = nodes.map(() => []);
  const definitions: SourceDefinition[][] = nodes.map(() => []);
  for (const use of parsed.styleUses) {
    if (use.offset < limit) {
      const index = owner(use.offset);
      if (index === -1) {
        return null;
      }
      uses[index].push(use);
    }
  }
  for (const definition of parsed.definitions) {
    if (definition.offset < limit) {
      const index = owner(definition.offset);
      if (index === -1) {
        return null;
      }
      definitions[index].push(definition);
    }
  }
  return {
    blocks: nodes.map((node, index) => ({
      node,
      parsed,
      styleUses: uses[index],
      definitions: definitions[index],
      runsOn: traits.runsOn(node),
      definitionBlock: traits.isDefinitionBlock(node),
      written: null,
    })),
    starts,
    ends,
  };
}

type StyleCounts = Map<string, Map<string, number>>;

function countUses(
  counts: StyleCounts,
  uses: readonly StyleUse[],
  by: number,
): void {
  for (const { key, value } of uses) {
    const tally = counts.get(key) ?? new Map<string, number>();
    const count = (tally.get(value) ?? 0) + by;
    if (count === 0) {
      tally.delete(value);
    } else {
      tally.set(value, count);
    }
    if (tally.size === 0) {
      counts.delete(key);
    } else {
      counts.set(key, tally);
    }
  }
}

/** The labels of link reference definitions, compared loosely. */
function looseLabel(text: string): string {
  return text
    .toLowerCase()
    .toUpperCase()
    .replace(/[\s>]+/g, '');
}

const LABEL_RE = /^ {0,3}\[((?:[^\]\\]|\\.)+)\]:/;

/**
 * A body as it was last read, block by block. A body written by changing a
 * few blocks of another is put together from the blocks that stayed and the
 * reading of the ones around the change, so that it need not be read again
 * as a whole.
 */
export class BodySnapshot {
  private stylesCache: ReadonlyMap<string, string> | undefined;
  /** The blocks holding definitions, in order. */
  private readonly defining: readonly SnapshotBlock[];
  private docCache: ProseMirrorNode | undefined;

  private constructor(
    readonly body: string,
    /** `null` when the blocks do not account for the whole body. */
    readonly reading: ReadBlocks | null,
    /** As `MarkdownWriter` gathers them from the top-level blocks. */
    readonly topDefinitions: string | null,
    private readonly counts: StyleCounts,
    /** The reading of the whole body, when it was read in one parse. */
    readonly whole: ParsedBody | null,
  ) {
    this.defining = (reading?.blocks ?? []).filter(
      (block) => block.definitions.length > 0,
    );
  }

  static of(parsed: ParsedBody, traits: BlockTraits): BodySnapshot {
    const nodes: ProseMirrorNode[] = [];
    for (let index = 0; index < parsed.doc.childCount; index++) {
      nodes.push(parsed.doc.child(index));
    }
    const read = readBlocks(parsed, nodes, traits);
    const texts = nodes
      .filter((node) => traits.isDefinitionBlock(node))
      .map((node) => node.textContent);
    const counts: StyleCounts = new Map();
    countUses(counts, parsed.styleUses, 1);
    return new BodySnapshot(
      parsed.body,
      read,
      texts.length === 0 ? null : texts.join('\n\n'),
      counts,
      parsed,
    );
  }

  /** Whether the blocks can be taken apart and put together again. */
  get incremental(): boolean {
    return this.reading !== null && this.reading.blocks.length > 0;
  }

  get blocks(): readonly SnapshotBlock[] {
    return this.reading?.blocks ?? [];
  }

  start(index: number): number {
    return this.reading?.starts[index] ?? 0;
  }

  end(index: number): number {
    return this.reading?.ends[index] ?? 0;
  }

  /** What was written between the block at `index` and the next one. */
  separator(index: number): string {
    return this.body.slice(this.end(index), this.start(index + 1));
  }

  get doc(): ProseMirrorNode {
    if (this.whole) {
      return this.whole.doc;
    }
    if (!this.docCache) {
      const nodes = this.blocks.map((block) => block.node);
      this.docCache = nodes[0].type.schema.topNodeType.create(null, nodes);
    }
    return this.docCache;
  }

  get styles(): ReadonlyMap<string, string> {
    if (this.whole) {
      return this.whole.styles;
    }
    if (!this.stylesCache) {
      const styles = new Map<string, string>();
      let tied = false;
      for (const [key, tally] of this.counts) {
        let best: [string, number] | undefined;
        let ties = 0;
        for (const entry of tally) {
          if (!best || entry[1] > best[1]) {
            best = entry;
            ties = 0;
          } else if (entry[1] === best[1]) {
            ties++;
          }
        }
        tied ||= ties > 0;
        if (best) {
          styles.set(key, best[0]);
        }
      }
      // A tie goes to the style used first, which only the order of the
      // blocks tells.
      this.stylesCache = tied
        ? stylesOf(this.blocks.flatMap((block) => block.styleUses))
        : styles;
    }
    return this.stylesCache;
  }

  /** The body as the base of a writer, all of it. */
  base(): BaseDocument {
    return this.whole
      ? baseDocumentOf(this.whole)
      : this.part(0, this.blocks.length, new Map());
  }

  /**
   * The blocks from `from` to `to` as the base of a writer, as if the body
   * held only them. A block given a node in `nodes` is that node's source.
   */
  part(
    from: number,
    to: number,
    nodes: ReadonlyMap<number, ProseMirrorNode>,
  ): BaseDocument {
    const children: BaseNode[] = [];
    for (let index = from; index < to; index++) {
      const block = this.blocks[index];
      const base = baseNodeOf(block.parsed, block.node);
      if (!base) {
        throw new Error('A block of the snapshot has no source');
      }
      const node = nodes.get(index);
      children.push(node ? { ...base, node } : base);
    }
    return {
      children,
      separator: (index) => this.separator(from + index),
      leading: from === 0 ? this.body.slice(0, this.start(0)) : '',
      trailing:
        to === this.blocks.length ? this.body.slice(this.end(to - 1)) : '',
    };
  }

  /**
   * The link reference definitions outside the blocks from `from` to `to`
   * whose label `text` may use, as markdown to read it with.
   */
  definitionsFor(text: string, from: number, to: number): string {
    const loose = looseLabel(text);
    const inside = new Set(this.blocks.slice(from, to));
    const found: string[] = [];
    for (const block of this.defining) {
      if (inside.has(block)) {
        continue;
      }
      for (const definition of block.definitions) {
        const label = definition.text.match(LABEL_RE)?.[1];
        if (
          definition.kind === 'link' &&
          label &&
          loose.includes(looseLabel(label))
        ) {
          found.push(definition.text);
        }
      }
    }
    return found.join('\n\n');
  }

  /**
   * This body with the blocks from `from` to `to` replaced by `read`, whose
   * offsets are in `body`, the body that results.
   */
  splice(
    from: number,
    to: number,
    body: string,
    read: ReadBlocks,
  ): BodySnapshot {
    const old = this.reading;
    if (!old) {
      throw new Error('The snapshot cannot be taken apart');
    }
    const shift = body.length - this.body.length;
    const counts: StyleCounts = new Map(
      [...this.counts].map(([key, tally]) => [key, new Map(tally)]),
    );
    for (let index = from; index < to; index++) {
      countUses(counts, old.blocks[index].styleUses, -1);
    }
    for (const block of read.blocks) {
      countUses(counts, block.styleUses, 1);
    }
    return new BodySnapshot(
      body,
      {
        blocks: [
          ...old.blocks.slice(0, from),
          ...read.blocks,
          ...old.blocks.slice(to),
        ],
        starts: [
          ...old.starts.slice(0, from),
          ...read.starts,
          ...old.starts.slice(to).map((start) => start + shift),
        ],
        ends: [
          ...old.ends.slice(0, from),
          ...read.ends,
          ...old.ends.slice(to).map((end) => end + shift),
        ],
      },
      this.topDefinitions,
      counts,
      null,
    );
  }
}
