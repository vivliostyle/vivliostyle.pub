import type { Node as ProseMirrorNode, Schema } from '@tiptap/pm/model';

import { recordWritten, writeChange, writtenChildren } from './change';
import type { NotationDefinition } from './notation';
import { MarkdownParser, type ParsedBody } from './parse';
import { type BlockTraits, BodySnapshot } from './snapshot';
import { joinSource, splitSource } from './source';
import { MarkdownWriter, type WriteResult } from './write';

export interface ParsedMarkdown {
  doc: ProseMirrorNode;
  /** The frontmatter with its fences, or an empty string. */
  frontmatter: string;
}

export interface ReadOptions {
  /**
   * Whether the markdown is what a document was read from or written as,
   * whose reading the next save diffs against. Markdown read or written for
   * other reasons, such as a word or a node, is not kept: it would push the
   * document's out, and the save after it would read the whole body again.
   */
  keep?: boolean;
}

export interface SerializeOptions extends ReadOptions {
  /**
   * The markdown the document was last read from or written as. Unchanged
   * blocks keep its source, and frontmatter, line endings and the trailing
   * newline come from it.
   */
  baseline?: string;
  /** Frontmatter written instead of the baseline's. */
  frontmatter?: string;
  /**
   * The document was read with definitions that are not quite these, e.g.
   * other versions of them. Reading the output back cannot prove it right,
   * so only blocks written anew are checked and text that was not edited
   * stays as written.
   */
  approximate?: boolean;
}

/** Names and versions of the definitions a document was read with. */
export function notationSignature(
  notations: readonly NotationDefinition[],
): string {
  return notations
    .map((notation) => `${notation.name}@${notation.version ?? 1}`)
    .join(' ');
}

const CACHE_SIZE = 4;

/** Converts between markdown and documents of one schema. */
export class MarkdownPipeline {
  readonly parser: MarkdownParser;
  readonly writer: MarkdownWriter;
  readonly signature: string;
  private readonly snapshots = new Map<string, BodySnapshot>();
  readonly traits: BlockTraits;

  constructor(
    schema: Schema,
    readonly notations: readonly NotationDefinition[],
  ) {
    this.parser = new MarkdownParser(schema, notations);
    this.writer = new MarkdownWriter(this.parser, notations);
    this.signature = notationSignature(notations);
    this.traits = {
      isUnwritten: (node) => this.writer.isUnwritten(node),
      runsOn: (node) => this.writer.runsOn(node),
      isDefinitionBlock: (node) => this.writer.isDefinitionBlock(node),
    };
  }

  /** Bodies are read once: a save reads back what the next save diffs. */
  private snapshotOf(body: string, keep: boolean): BodySnapshot {
    const cached = this.snapshots.get(body);
    if (cached) {
      if (keep) {
        this.snapshots.delete(body);
        this.snapshots.set(body, cached);
      }
      return cached;
    }
    const snapshot = BodySnapshot.of(this.parser.parseBody(body), this.traits);
    return keep ? this.remember(snapshot) : snapshot;
  }

  private remember(snapshot: BodySnapshot): BodySnapshot {
    this.snapshots.delete(snapshot.body);
    this.snapshots.set(snapshot.body, snapshot);
    if (this.snapshots.size > CACHE_SIZE) {
      const oldest = this.snapshots.keys().next().value;
      if (oldest !== undefined) {
        this.snapshots.delete(oldest);
      }
    }
    return snapshot;
  }

  parseBody(body: string, { keep = true }: ReadOptions = {}): ParsedBody {
    const { whole } = this.snapshotOf(body, keep);
    if (whole) {
      return whole;
    }
    const parsed = this.parser.parseBody(body);
    if (keep) {
      this.remember(BodySnapshot.of(parsed, this.traits));
    }
    return parsed;
  }

  parse(markdown: string, { keep = true }: ReadOptions = {}): ParsedMarkdown {
    const { frontmatter, body } = splitSource(markdown);
    return { doc: this.snapshotOf(body, keep).doc, frontmatter };
  }

  /**
   * Writes the document as markdown that reads back as it. Throws
   * `MarkdownWriteError` when no markdown the writer can make does.
   */
  serialize(doc: ProseMirrorNode, options: SerializeOptions = {}): string {
    return this.serializeWithResult(doc, options).markdown;
  }

  serializeWithResult(
    doc: ProseMirrorNode,
    options: SerializeOptions = {},
  ): WriteResult {
    const { keep = true } = options;
    const source = splitSource(options.baseline ?? '');
    const frontmatter = options.frontmatter ?? source.frontmatter;
    const snapshot = this.snapshotOf(source.body, keep);
    // A file of frontmatter alone may end at its closing fence.
    const head = (body: string) =>
      frontmatter && body && !frontmatter.endsWith('\n')
        ? `${frontmatter}\n`
        : frontmatter;
    const change =
      !options.approximate && frontmatter === source.frontmatter
        ? writeChange(this, doc, snapshot, !frontmatter)
        : null;
    if (change?.snapshot && keep) {
      this.remember(change.snapshot);
    }
    const result =
      change ??
      this.writeWhole(doc, snapshot, head, Boolean(options.approximate), keep);
    return {
      markdown: joinSource(
        { ...source, frontmatter: head(result.markdown) },
        result.markdown,
      ),
      strategy: result.strategy,
    };
  }

  private writeWhole(
    doc: ProseMirrorNode,
    snapshot: BodySnapshot,
    head: (body: string) => string,
    approximate: boolean,
    keep: boolean,
  ): WriteResult {
    const result = this.writer.writeBody(
      doc,
      snapshot.base(),
      snapshot.styles,
      {
        bareStart: !head(''),
        // The whole file is read back, so a body that would start frontmatter
        // of its own is caught too. An unchanged body is parsed already.
        check: approximate
          ? null
          : (body, layout) => {
              const read = splitSource(head(body) + body);
              const readBody = this.parseBody(read.body, { keep });
              if (read.body !== body) {
                const first = this.writer.difference(readBody.doc, doc);
                return new Set(first === -1 ? [] : [first]);
              }
              return this.writer.differences(readBody, doc, layout);
            },
      },
    );
    const reading = this.snapshots.get(result.markdown)?.reading;
    if (!approximate && reading) {
      recordWritten(
        reading,
        result.layout,
        writtenChildren(this.writer, doc, 0, doc.childCount),
      );
    }
    return result;
  }
}
