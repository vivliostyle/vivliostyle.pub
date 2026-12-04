import { Extension, InputRule, Node } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import {
  type EditorState,
  type Plugin,
  PluginKey,
  TextSelection,
  type Transaction,
} from '@tiptap/pm/state';
import { characterEntitiesLegacy } from 'character-entities-legacy';
import { decodeString } from 'micromark-util-decode-string';

import {
  attributesFinder,
  type FoundAttributes,
  type FoundNode,
  type NodeAttributesOf,
  nodeAttributesPlugin,
} from '../../../node-attributes';
import { touchesNodes } from '../../changes';
import { hasDocumentNotation } from '../../extension';
import { childrenOf, type UnknownMdastNode } from '../../mdast';
import { transformPlugin } from '../../micromark';
import { defineNotation, type WriteContext } from '../../notation';
import {
  attributesAt,
  formatAttributes,
  type InlineAttributes,
  isAttributeName,
  renderedAttributes,
  writableAttributes,
} from './attributes';
import { Slugger } from './slug';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    headingAttributes: {
      /**
       * Gives the heading the selection is in the attributes, or takes them
       * away with `null`.
       */
      setHeadingAttributes: (attributes: InlineAttributes | null) => ReturnType;
    };
    sectionEnd: {
      /** Inserts a line that ends the section of the level. */
      insertSectionEnd: (level: number) => ReturnType;
    };
  }
}

interface HeadingMdast extends UnknownMdastNode {
  depth?: number;
  attributes?: InlineAttributes;
  /** `{…}` was on the line after, where VFM sections ignore closing hashes. */
  nextLine?: boolean;
}

function characterReferenceEnd(text: string, index: number): number {
  const rest = text.slice(index);
  const numeric = rest.match(/^&#(?:[xX][\da-fA-F]+|\d+);?/)?.[0];
  if (numeric) {
    return index + numeric.length;
  }
  const named = rest.match(/^&[A-Za-z][A-Za-z\d]*;/)?.[0];
  if (named && decodeString(named) !== named) {
    return index + named.length;
  }
  const word = rest.match(/^&([A-Za-z\d]+)/)?.[1] ?? '';
  let longest = 0;
  // remark 8 also reads these references without the semicolon, as HTML
  // does.
  for (const name of characterEntitiesLegacy) {
    if (name.length > longest && word.startsWith(name)) {
      longest = name.length;
    }
  }
  return longest > 0 ? index + 1 + longest : -1;
}

/** The end of a reference at `index`, as remark 8 reads one, or -1. */
function bracketReferenceEnd(text: string, index: number): number {
  let at = text[index] === '!' ? index + 1 : index;
  if (text[at] !== '[') {
    return -1;
  }
  const call = text.slice(at).match(/^\[\^[^\s\]]+\]/)?.[0];
  if (call) {
    return at + call.length;
  }
  if (text[at + 1] === '^') {
    return -1;
  }
  const open = ++at;
  let depth = 0;
  let bracketed = false;
  for (; at < text.length; at++) {
    const char = text[at];
    if (char === '\\') {
      at++;
    } else if (char === '[') {
      bracketed = true;
      depth++;
    } else if (char === ']') {
      if (depth === 0) {
        break;
      }
      depth--;
    }
  }
  if (text[at] !== ']') {
    return -1;
  }
  const empty = at === open;
  at++;
  let full = false;
  if (text[at] === '[') {
    at++;
    let end = at;
    while (end < text.length && text[end] !== '[' && text[end] !== ']') {
      end += text[end] === '\\' ? 2 : 1;
    }
    if (text[end] === ']') {
      full = end > at;
      at = end + 1;
    }
  } else if (empty) {
    return -1;
  }
  return !full && bracketed ? -1 : at;
}

/**
 * Where remark 8, which VFM 2 reads markdown with, starts the text node that
 * ends `text`, the source of text with no syntax micromark reads: escapes,
 * character references and references are nodes of their own there.
 */
function remarkTextStart(text: string): number {
  let start = 0;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    let end = -1;
    if (char === '\\' && /[!-/:-@[-`{-~]/.test(text[index + 1] ?? '')) {
      end = index + 2;
    } else if (char === '&') {
      end = characterReferenceEnd(text, index);
    } else if (char === '[' || (char === '!' && text[index + 1] === '[')) {
      end = bracketReferenceEnd(text, index);
    }
    if (end !== -1) {
      start = end;
      index = end - 1;
    }
  }
  return start;
}

/**
 * The attributes that end `text`, the source of a heading's last text node
 * as remark 8 has it, and where they start: VFM reads them from the last
 * `{`, where the text has more than whitespace before it.
 */
function trailingAttributes(
  text: string,
): { attributes: InlineAttributes; start: number } | null {
  const value = text.trimEnd();
  const start = value.lastIndexOf('{');
  const found = start > 0 ? attributesAt(value, start) : null;
  return found && found.end === value.length && /\S/.test(value.slice(0, start))
    ? { attributes: found.attributes, start }
    : null;
}

/** Whether VFM reads `{…}` written after `text` on its line as `attributes`. */
function readsOnSameLine(
  text: string,
  written: string,
  attributes: InlineAttributes,
): boolean {
  const line = `${text} ${written}`;
  const found = trailingAttributes(line.slice(remarkTextStart(line)));
  return JSON.stringify(found?.attributes) === JSON.stringify(attributes);
}

function isAtx(node: UnknownMdastNode, source: string): boolean {
  const { start, end } = node.position ?? {};
  return (
    start?.offset !== undefined &&
    end?.offset !== undefined &&
    !source.slice(start.offset, end.offset).includes('\n')
  );
}

function sameLineAttributes(heading: HeadingMdast, source: string): boolean {
  const last = childrenOf(heading).at(-1);
  const start = last?.position?.start.offset;
  const end = last?.position?.end.offset;
  if (last?.type !== 'text' || start === undefined || end === undefined) {
    return false;
  }
  const text = source.slice(start, end);
  const textStart = remarkTextStart(text);
  const found = trailingAttributes(text.slice(textStart));
  if (!found) {
    return false;
  }
  const kept = text.slice(0, textStart + found.start).trimEnd();
  last.value = decodeString(kept);
  last.position = {
    start: last.position?.start ?? { line: 0, column: 0 },
    end: {
      line: last.position?.end.line ?? 0,
      column: (last.position?.start.column ?? 0) + kept.length,
      offset: start + kept.length,
    },
  };
  heading.attributes = found.attributes;
  return true;
}

function pointAt(source: string, offset: number, line: number) {
  return {
    line,
    column: offset - source.lastIndexOf('\n', offset - 1),
    offset,
  };
}

/**
 * `{…}` at the start of the line after an ATX heading, the first line of a
 * paragraph that starts where the heading does, is the heading's: VFM reads
 * it as written and leaves the rest to the paragraph. It drops one after
 * attributes on the heading's own line.
 */
function nextLineAttributes(
  parent: UnknownMdastNode,
  index: number,
  source: string,
  dropped: boolean,
): void {
  const children = childrenOf(parent);
  const heading = children[index] as HeadingMdast;
  const next = children[index + 1];
  const headingStart = heading.position?.start;
  const start = next?.position?.start;
  const end = next?.position?.end;
  const first = childrenOf(next ?? { type: '' })[0];
  const firstEnd = first?.position?.end.offset;
  if (
    next?.type !== 'paragraph' ||
    !headingStart ||
    !end ||
    start?.offset === undefined ||
    start.line !== (heading.position?.end.line ?? 0) + 1 ||
    start.column !== headingStart.column ||
    first?.type !== 'text' ||
    first.position?.start.offset !== start.offset ||
    firstEnd === undefined
  ) {
    return;
  }
  const lineEnd = source.indexOf('\n', start.offset);
  const line = source.slice(
    start.offset,
    lineEnd === -1 ? source.length : lineEnd,
  );
  const found = attributesAt(line, 0);
  if (!found) {
    return;
  }
  const text = first.value ?? '';
  const restOfLine = line.slice(found.end);
  let rest: { offset: number; line: number; value: string } | null = null;
  if (/\S/.test(restOfLine)) {
    const read = decodeString(line.slice(0, found.end));
    if (!text.startsWith(read)) {
      return;
    }
    rest = {
      offset: start.offset + found.end,
      line: start.line,
      value: text.slice(read.length),
    };
  } else if (end.line !== start.line) {
    // A line that ends in other syntax, like a hard break, is left alone.
    if (firstEnd <= lineEnd) {
      return;
    }
    const after = source.slice(lineEnd + 1).match(/^[ \t>]*/)?.[0] ?? '';
    rest = {
      offset: lineEnd + 1 + after.length,
      line: start.line + 1,
      value: text.slice(text.indexOf('\n') + 1),
    };
  }
  if (!dropped) {
    heading.attributes = found.attributes;
  }
  heading.nextLine = true;
  const headingEnd = start.offset + (rest ? found.end : line.length);
  heading.position = {
    start: headingStart,
    end: pointAt(source, Math.min(headingEnd, end.offset ?? 0), start.line),
  };
  if (!rest) {
    children.splice(index + 1, 1);
    return;
  }
  const restStart = pointAt(source, rest.offset, rest.line);
  next.position = { start: restStart, end };
  if (rest.value === '' && firstEnd <= rest.offset) {
    next.children = childrenOf(next).slice(1);
  } else {
    first.value = rest.value;
    first.position = { start: restStart, end: first.position?.end ?? end };
  }
}

/** Whether a list item's marker is alone on its line, with nothing after. */
function isBareItem(item: UnknownMdastNode, source: string): boolean {
  const start = item.position?.start.offset;
  return (
    start !== undefined &&
    /^(?:[-*+]|\d{1,9}[.)])(?:\n|$)/.test(source.slice(start))
  );
}

function readHeadingAttributes(tree: UnknownMdastNode, source: string): void {
  // VFM reads the lines in a list item whose marker is alone on its line
  // with a space more than the item's content has, so `{` does not start
  // the line after a heading there.
  const visit = (parent: UnknownMdastNode, bareItem: boolean) => {
    const children = childrenOf(parent);
    for (let index = 0; index < children.length; index++) {
      const child = children[index];
      if (child.type === 'heading') {
        if (isAtx(child, source)) {
          const own = sameLineAttributes(child as HeadingMdast, source);
          if (!bareItem) {
            nextLineAttributes(parent, index, source, own);
          }
        }
      } else {
        visit(
          child,
          child.type === 'listItem'
            ? isBareItem(child, source)
            : child.type !== 'blockquote' && bareItem,
        );
      }
    }
  };
  visit(tree, false);
}

function attributesOf(node: ProseMirrorNode): InlineAttributes | null {
  const { attributes } = node.attrs;
  return attributes &&
    typeof attributes === 'object' &&
    Object.keys(attributes).length > 0
    ? (attributes as InlineAttributes)
    : null;
}

/**
 * Whether VFM reads `{…}` after the heading's content on its line: the
 * content has to end with text that is not only whitespace.
 */
function takesSameLineAttributes(node: ProseMirrorNode): boolean {
  const last = node.lastChild;
  return Boolean(
    last?.isText && last.marks.length === 0 && /\S/.test(last.text ?? ''),
  );
}

/**
 * The closing sequence as VFM reads it: one before attributes that have to
 * go on the next line does not keep the heading from opening a section.
 */
function closingOf(node: ProseMirrorNode): string {
  const closing = node.attrs.closingSequence;
  return typeof closing === 'string' &&
    (!attributesOf(node) || takesSameLineAttributes(node))
    ? closing
    : '';
}

function writeHeading(node: ProseMirrorNode, context: WriteContext): string {
  const attributes = attributesOf(node) ?? {};
  const written = formatAttributes(attributes) ?? '';
  const level = Number(node.attrs.level) || 1;
  const closing = closingOf(node);
  const line = context
    .inline(node, { singleLine: true })
    .replaceAll('\n', '&#10;');
  const head = `${'#'.repeat(level)}${line ? ` ${line}` : ''}`;
  const last = node.lastChild;
  // Escapes and references in the text before them hide them from VFM.
  const sameLine =
    last !== null &&
    takesSameLineAttributes(node) &&
    readsOnSameLine(
      context.inline(node.type.create(node.attrs, last), { singleLine: true }),
      written,
      attributes,
    );
  const base = context.base?.text;
  const nextLine =
    !sameLine ||
    (!closing &&
      base != null &&
      /^[ \t]*#[^\n]*\n\{[^\n]*\}[ \t]*$/.test(base));
  return nextLine ? `${head}\n${written}` : `${head} ${written}${closing}`;
}

const HeadingAttributes = Extension.create({
  name: 'headingAttributes',

  addGlobalAttributes() {
    return [
      {
        types: ['heading'],
        attributes: {
          attributes: {
            default: null,
            parseHTML: () => null,
            // The id that VFM gives the heading is put on by the view.
            renderHTML: (attrs) => renderedAttributes(attrs.attributes),
          },
        },
      },
    ];
  },

  addCommands() {
    return {
      setHeadingAttributes:
        (attributes) =>
        ({ editor, state, tr, dispatch }) => {
          if (!hasDocumentNotation(editor, this.name)) {
            return false;
          }
          const { $from } = state.selection;
          if ($from.parent.type.name !== 'heading') {
            return false;
          }
          const written =
            attributes && Object.keys(attributes).length > 0
              ? writableAttributes(attributes)
              : null;
          // Attributes that have to go on the next line would make a heading
          // with a closing sequence open a section.
          if (
            (attributes && Object.keys(attributes).length > 0 && !written) ||
            Object.keys(attributes ?? {}).some(
              (name) => !isAttributeName(name),
            ) ||
            (written && $from.parent.content.size === 0) ||
            (written &&
              $from.parent.attrs.closingSequence &&
              !takesSameLineAttributes($from.parent))
          ) {
            return false;
          }
          dispatch?.(
            tr.setNodeMarkup($from.before(), undefined, {
              ...$from.parent.attrs,
              attributes: written,
            }),
          );
          return true;
        },
    };
  },

  // `{…}` typed at the end of a heading, where VFM reads it, becomes its
  // attributes.
  addInputRules() {
    return [
      new InputRule({
        find: /(?<!\\)([ \t]*)(\{[^{}\n]*\})$/,
        handler: ({ state, range, match }) => {
          const $from = state.doc.resolve(range.from);
          const heading = $from.parent;
          const found = attributesAt(match[2] ?? '', 0);
          const before = state.doc.textBetween(
            $from.start(),
            range.from,
            undefined,
            '\ufffc',
          );
          if (
            heading.type.name !== 'heading' ||
            !hasDocumentNotation(this.editor, this.name) ||
            range.to !== $from.end() ||
            !found ||
            found.end !== (match[2] ?? '').length ||
            !/\S/.test(before) ||
            $from.nodeBefore?.isText !== true ||
            $from.nodeBefore.marks.length > 0
          ) {
            return null;
          }
          const written = writableAttributes(found.attributes);
          if (!written) {
            return null;
          }
          const { tr } = state;
          tr.delete(range.from, range.to);
          tr.setNodeMarkup($from.before(), undefined, {
            ...heading.attrs,
            attributes: Object.keys(written).length > 0 ? written : null,
          });
        },
      }),
    ];
  },

  addProseMirrorPlugins() {
    return [headingIdsPlugin()];
  },
});

export const headingAttributesNotation = defineNotation({
  name: 'headingAttributes',
  version: 1,
  extensions: [HeadingAttributes],
  attributes: ['heading:attributes'],
  remarkPlugins: [transformPlugin(readHeadingAttributes)],
  fromMarkdown: {
    heading: (node, context, next) => {
      const { attributes, nextLine } = node as HeadingMdast;
      const result = next();
      if ((!attributes && !nextLine) || !result || Array.isArray(result)) {
        return result;
      }
      const heading = result as ProseMirrorNode;
      if (heading.type.name !== 'heading') {
        return result;
      }
      // VFM sections a heading with `{…}` on the line after whatever closing
      // sequence it has, which is left out where the heading is written anew.
      const closing = nextLine
        ? null
        : (context.source(node).match(/[ \t]+#+[ \t]*$/)?.[0] ?? null);
      return heading.type.create(
        {
          ...heading.attrs,
          closingSequence: closing,
          attributes: attributes ?? null,
        },
        heading.content,
        heading.marks,
      );
    },
  },
  nodes: {
    heading: {
      write: (node, context, next) =>
        attributesOf(node) ? writeHeading(node, context) : next(),
      writtenAttrs: (attrs, node) => {
        const { attributes } = attrs;
        const written =
          attributes &&
          typeof attributes === 'object' &&
          Object.keys(attributes).length > 0
            ? writableAttributes(attributes as InlineAttributes)
            : null;
        return {
          ...attrs,
          closingSequence: closingOf(node) || null,
          attributes: written,
        };
      },
    },
  },
});

/** The text of a heading that VFM makes its id of. */
export function headingText(node: ProseMirrorNode): string {
  let text = '';
  const visit = (parent: ProseMirrorNode) => {
    parent.forEach((child) => {
      if (child.isText) {
        text += child.text ?? '';
      } else if (child.type.name === 'inlineImage') {
        text += String(child.attrs.alt ?? '');
      } else if (child.type.name !== 'inlineFootnote' && !child.isAtom) {
        visit(child);
      }
    });
  };
  visit(node);
  return withoutTags(text);
}

/** The text without what looks like HTML tags, as VFM leaves them out. */
function withoutTags(text: string): string {
  let result = '';
  let index = 0;
  while (index < text.length) {
    const open = text.indexOf('<', index);
    if (open === -1) {
      break;
    }
    const close = text.indexOf('>', open + 1);
    const next = text.indexOf('<', open + 1);
    if (close === -1) {
      break;
    }
    if (next !== -1 && next < close) {
      result += text.slice(index, next);
      index = next;
      continue;
    }
    result += text.slice(index, open);
    index = close + 1;
  }
  return result + text.slice(index);
}

export interface DocumentId {
  id: string;
  /** What has the id: a heading, a figure, an image in text or code. */
  kind: 'heading' | 'figure' | 'image' | 'code';
  pos: number;
  node: ProseMirrorNode;
  /** The id was given in the markdown, rather than made of a heading. */
  explicit: boolean;
}

function explicitId(attributes: unknown): string | null {
  const id = (attributes as InlineAttributes | null)?.id;
  return typeof id === 'string' && id ? id : null;
}

/** Where the meta of an info string starts: after its first word and the blanks after it. */
function metaStart(info: string): number | null {
  const word = info.match(/^[ \t]*/)?.[0].length ?? 0;
  let index = word;
  while (index < info.length && info[index] !== ' ' && info[index] !== '\t') {
    index++;
  }
  if (index === word) {
    return null;
  }
  const start = index;
  while (info[index] === ' ' || info[index] === '\t') {
    index++;
  }
  return index === start || index === info.length ? null : index;
}

/** The `{#id}` among the attributes of a code block's info string. */
export function codeBlockId(info: unknown): string | null {
  return explicitId(codeBlockAttributes(info));
}

/**
 * The attributes of the first `{…}` in the meta of an info string, after
 * whitespace and outside quotes, as VFM finds them, and where they are in
 * the info string.
 */
export function findCodeBlockAttributes(
  info: unknown,
): { attributes: InlineAttributes; from: number; to: number } | null {
  if (typeof info !== 'string') {
    return null;
  }
  const start = metaStart(info);
  if (start === null) {
    return null;
  }
  let quoted = false;
  for (let index = start; index < info.length; index++) {
    const char = info[index];
    if (char === '"') {
      quoted = !quoted;
    } else if (
      char === '{' &&
      !quoted &&
      (index === start || /\s/.test(info[index - 1]))
    ) {
      const found = attributesAt(info, index);
      if (found && Object.keys(found.attributes).length > 0) {
        return { attributes: found.attributes, from: index, to: found.end };
      }
    }
  }
  return null;
}

export function codeBlockAttributes(info: unknown): InlineAttributes | null {
  return findCodeBlockAttributes(info)?.attributes ?? null;
}

const textOfHeading = new WeakMap<ProseMirrorNode, string>();

function cachedHeadingText(node: ProseMirrorNode): string {
  let text = textOfHeading.get(node);
  if (text === undefined) {
    text = headingText(node);
    textOfHeading.set(node, text);
  }
  return text;
}

interface HeadingId {
  node: ProseMirrorNode;
  /** Null for a line that ends a section, which VFM writes nothing for. */
  id: string | null;
  explicit: boolean;
}

/**
 * The ids VFM gives the document's headings by their positions, with the
 * lines that end sections, as it reads a line that ends none as an empty
 * heading.
 */
function headingIds(doc: ProseMirrorNode): Map<number, HeadingId> {
  const ids = new Map<number, HeadingId>();
  const slugger = new Slugger();
  const ends = sectionEnds(doc);
  doc.descendants((node, pos) => {
    if (node.type.name === 'heading') {
      const own = explicitId(node.attrs.attributes);
      ids.set(pos, {
        node,
        id: own
          ? slugger.slug(own, true)
          : slugger.slug(cachedHeadingText(node)),
        explicit: Boolean(own),
      });
      return false;
    }
    if (node.type.name === 'sectionEnd') {
      // VFM reads the line as an empty heading before it ends a section,
      // and it stays one where it ends none.
      const id = slugger.slug('');
      ids.set(pos, { node, id: ends.get(pos) ? null : id, explicit: false });
      return false;
    }
    return !node.isTextblock;
  });
  return ids;
}

/**
 * The ids VFM gives the document's headings, figures, images and code, in
 * the order of the document: a heading's own id, or one made of its text,
 * numbered where it repeats.
 */
export function documentIds(doc: ProseMirrorNode): DocumentId[] {
  const ids: DocumentId[] = [];
  const headings = headingIds(doc);
  doc.descendants((node, pos) => {
    switch (node.type.name) {
      case 'heading':
      case 'sectionEnd': {
        const found = headings.get(pos);
        if (found?.id != null) {
          const { id, explicit } = found;
          ids.push({ id, kind: 'heading', pos, node, explicit });
        }
        return false;
      }
      case 'image':
      case 'inlineImage': {
        const own = explicitId(node.attrs.attributes);
        if (own) {
          ids.push({
            id: own,
            kind: node.type.name === 'image' ? 'figure' : 'image',
            pos,
            node,
            explicit: true,
          });
        }
        return false;
      }
      case 'codeBlock': {
        const own = codeBlockId(node.attrs.language);
        if (own) {
          ids.push({ id: own, kind: 'code', pos, node, explicit: true });
        }
        return false;
      }
      default:
        return true;
    }
  });
  return ids;
}

const isHeading = (node: ProseMirrorNode) =>
  node.type.name === 'heading' || node.type.name === 'sectionEnd';

// The ids and the sections depend on the headings alone, and on their text
// and its marks.
function touchesHeadings(tr: Transaction): boolean {
  return touchesNodes(tr, isHeading, isHeading);
}

const findHeadingIds = attributesFinder((doc) =>
  [...headingIds(doc)].map(
    ([pos, { node, id }]): FoundNode => ({
      node,
      pos,
      attributes: id === null ? {} : { id },
    }),
  ),
);

const headingIdsKey = new PluginKey<FoundAttributes>('headingIds');

const headingIdOf: NodeAttributesOf = (node, view, ...rest) =>
  headingIdsKey.getState(view.state)?.get(node, view, ...rest) ?? null;

// The ids depend on every heading before, so the view puts them on rather
// than the schema.
function headingIdsPlugin(): Plugin {
  return nodeAttributesPlugin<FoundAttributes>({
    key: headingIdsKey,
    state: {
      init: (_, { doc }) => findHeadingIds(doc),
      apply: (tr, found) =>
        tr.docChanged && touchesHeadings(tr) ? findHeadingIds(tr.doc) : found,
    },
    nodeAttributes: { heading: headingIdOf, sectionEnd: headingIdOf },
  });
}

/**
 * The heading each line that ends a section ends, by the line's position,
 * as VFM sections the top level: a heading opens a section unless its
 * closing sequence is as long as its level, and any heading ends the open
 * sections of its level and deeper.
 */
export function sectionEnds(
  doc: ProseMirrorNode,
): Map<number, ProseMirrorNode | null> {
  const ends = new Map<number, ProseMirrorNode | null>();
  const open: (ProseMirrorNode | null)[] = [];
  doc.forEach((node, pos) => {
    if (node.type.name !== 'heading' && node.type.name !== 'sectionEnd') {
      return;
    }
    const level = Number(node.attrs.level) || 1;
    if (node.type.name === 'sectionEnd') {
      const ended = open[level];
      ends.set(pos, ended ?? null);
      open.length = Math.min(open.length, level);
      // One that ends nothing is an empty heading, and opens a section.
      if (ended === undefined) {
        open[level] = node;
      }
      return;
    }
    open.length = Math.min(open.length, level);
    const closing = closingOf(node).trim().length;
    if (closing < level) {
      open[level] = node;
    }
  });
  return ends;
}

const findSectionEnds = attributesFinder((doc) => {
  const ends = sectionEnds(doc);
  const found: FoundNode[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name !== 'sectionEnd') {
      return !node.isTextblock;
    }
    if (!ends.has(pos)) {
      found.push({ node, pos, attributes: {} });
      return false;
    }
    const ended = ends.get(pos);
    const text = ended && cachedHeadingText(ended);
    found.push({
      node,
      pos,
      attributes: {
        'data-hashes': '#'.repeat(Number(node.attrs.level) || 1),
        ...(!ended
          ? { 'data-ends-nothing': '' }
          : text
            ? { 'data-ends': text }
            : { 'data-ends-empty': '' }),
      },
    });
    return false;
  });
  return found;
});

const sectionEndsKey = new PluginKey<FoundAttributes>('sectionEnds');

function sectionEndsPlugin(): Plugin {
  return nodeAttributesPlugin<FoundAttributes>({
    key: sectionEndsKey,
    state: {
      init: (_, { doc }) => findSectionEnds(doc),
      apply: (tr, found) =>
        tr.docChanged && touchesHeadings(tr) ? findSectionEnds(tr.doc) : found,
    },
    nodeAttributes: {
      sectionEnd: (node, view, ...rest) =>
        sectionEndsKey.getState(view.state)?.get(node, view, ...rest) ?? null,
    },
  });
}

function closingSequencesPlugin(): Plugin {
  return nodeAttributesPlugin({
    key: new PluginKey('closingSequences'),
    nodeAttributes: {
      // The closing sequence is no text of the heading, but has to be seen
      // to be taken off.
      heading: (node) => {
        const closing = closingOf(node).trim();
        return closing ? { 'data-closing-sequence': closing } : null;
      },
    },
  });
}

/**
 * The heading at the caret with the hashes that end it, after whitespace or
 * alone, made its closing sequence, as long as its level at least so that it
 * opens no section; or null where they would be none.
 */
function closedHeading(
  state: EditorState,
): { from: number; to: number; heading: ProseMirrorNode } | null {
  const { $from, empty } = state.selection;
  const heading = $from.parent;
  const last = heading.lastChild;
  if (
    !empty ||
    heading.type.name !== 'heading' ||
    heading.attrs.closingSequence ||
    $from.parentOffset !== heading.content.size ||
    !last?.isText ||
    last.marks.length > 0
  ) {
    return null;
  }
  const text = last.text ?? '';
  const match = text.match(/(^|[ \t]+)(#+)[ \t]*$/);
  if (!match || (match[1] === '' && heading.childCount > 1)) {
    return null;
  }
  const level = Number(heading.attrs.level) || 1;
  const to = $from.pos;
  const from = to - (text.length - (match.index ?? 0));
  const content = heading.content.cut(0, heading.content.size - (to - from));
  const closed = heading.type.create(
    {
      ...heading.attrs,
      closingSequence: ` ${'#'.repeat(Math.max(level, match[2]?.length ?? 0))}`,
    },
    content,
    heading.marks,
  );
  // Attributes that would go on the next line without the hashes would make
  // VFM drop the closing sequence.
  return closingOf(closed) ? { from, to, heading: closed } : null;
}

export const SectionEnd = Node.create({
  name: 'sectionEnd',
  group: 'block',
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      level: {
        default: 1,
        parseHTML: (element) =>
          Number(element.getAttribute('data-section-end')) || 1,
        renderHTML: () => ({}),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-section-end]' }];
  },

  renderText({ node }) {
    return '#'.repeat(Number(node.attrs.level) || 1);
  },

  // VFM writes nothing for the line. The view shows what it ends, since
  // that depends on the headings before it.
  renderHTML({ node }) {
    return ['div', { 'data-section-end': String(node.attrs.level ?? 1) }];
  },

  addCommands() {
    return {
      insertSectionEnd:
        (level) =>
        ({ editor, commands }) =>
          hasDocumentNotation(editor, this.name) &&
          level >= 1 &&
          level <= 6 &&
          commands.insertContent({ type: this.name, attrs: { level } }),
    };
  },

  // A paragraph of hashes alone is the line, as Enter ends it. Hashes that
  // end a heading become its closing sequence then, and Backspace at its end
  // makes them text again.
  addKeyboardShortcuts() {
    return {
      Enter: () => {
        const { state, view } = this.editor;
        if (!hasDocumentNotation(this.editor, this.name)) {
          return false;
        }
        const closed = closedHeading(state);
        if (closed) {
          const { $from } = state.selection;
          view.dispatch(
            state.tr
              .delete(closed.from, closed.to)
              .setNodeMarkup($from.before(), undefined, closed.heading.attrs),
          );
          // Enter goes on to what it does at the end of any heading, which
          // depends on what the heading is in.
          return false;
        }
        const { $from, empty } = state.selection;
        const text = $from.parent.textContent;
        if (
          !empty ||
          $from.parent.type.name !== 'paragraph' ||
          $from.parentOffset !== $from.parent.content.size ||
          !/^#{1,6}$/.test(text) ||
          text.length !== $from.parent.content.size
        ) {
          return false;
        }
        return this.editor.commands.command(({ tr, dispatch }) => {
          const paragraph = state.schema.nodes.paragraph?.create();
          if (!paragraph) {
            return false;
          }
          if (dispatch) {
            const start = $from.before();
            tr.replaceWith(start, $from.after(), [
              this.type.create({ level: text.length }),
              paragraph,
            ]);
            tr.setSelection(TextSelection.create(tr.doc, start + 2));
          }
          return true;
        });
      },
      Backspace: () => {
        const { state, view } = this.editor;
        const { $from, empty } = state.selection;
        const heading = $from.parent;
        if (
          !empty ||
          heading.type.name !== 'heading' ||
          !closingOf(heading) ||
          $from.parentOffset !== heading.content.size ||
          !hasDocumentNotation(this.editor, this.name)
        ) {
          return false;
        }
        view.dispatch(
          state.tr
            .setNodeMarkup($from.before(), undefined, {
              ...heading.attrs,
              closingSequence: null,
            })
            .insertText(
              heading.content.size > 0
                ? closingOf(heading).trimEnd()
                : closingOf(heading).trim(),
            ),
        );
        return true;
      },
    };
  },

  addProseMirrorPlugins() {
    return [sectionEndsPlugin(), closingSequencesPlugin()];
  },
});

function isSectionEndLine(node: HeadingMdast, source: string): boolean {
  return (
    !node.attributes &&
    childrenOf(node).length === 0 &&
    /^#+$/.test(source.trim()) &&
    source.trim().length === node.depth
  );
}

export const sectionEndNotation = defineNotation({
  name: 'sectionEnd',
  version: 1,
  extensions: [SectionEnd],
  fromMarkdown: {
    heading: (node, context, next) =>
      isSectionEndLine(node as HeadingMdast, context.source(node))
        ? context.schema.nodes.sectionEnd?.create({ level: node.depth })
        : next(),
  },
  nodes: {
    sectionEnd: (node) => '#'.repeat(Number(node.attrs.level) || 1),
    heading: {
      write: (_, __, next) => next(),
      // An empty heading is written as a line of hashes, which is what VFM
      // ends a section with, and an empty heading where none is open.
      writtenAs: (node) =>
        node.content.size === 0 &&
        !node.attrs.closingSequence &&
        !attributesOf(node)
          ? { type: 'sectionEnd', attrs: { level: node.attrs.level } }
          : null,
    },
  },
});
