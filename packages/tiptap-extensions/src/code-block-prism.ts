import { type Attribute, Extension, mergeAttributes } from '@tiptap/core';
import { CodeBlock } from '@tiptap/extension-code-block';
import { DOMSerializer, type Node as ProseMirrorNode } from '@tiptap/pm/model';
import type { EditorState, Transaction } from '@tiptap/pm/state';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import { AttrStep } from '@tiptap/pm/transform';
import {
  Decoration,
  DecorationSet,
  type EditorView,
  type NodeView,
} from '@tiptap/pm/view';
import { decodeString } from 'micromark-util-decode-string';

import { codeHighlighterOf, type HighlightToken } from './code-highlighter';
import {
  formatAttributes,
  renderedAttributes,
} from './markdown/notations/vfm/attributes';
import {
  codeBlockAttributes,
  findCodeBlockAttributes,
} from './markdown/notations/vfm/headings';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    codeBlockInfo: {
      /**
       * Replaces the info string, everything after the opening fence, of the
       * code block at `pos`, or of the one holding the selection.
       */
      setCodeBlockInfo: (infoString: string, pos?: number) => ReturnType;
      /**
       * Sets the caption VFM gives the code block holding the selection, or
       * takes it away with an empty string, keeping the rest of its info
       * string as written.
       */
      setCodeBlockCaption: (caption: string) => ReturnType;
    };
  }
}

/** The code block that holds the whole text selection. */
export function findSelectedCodeBlock(
  state: EditorState,
): { pos: number; node: ProseMirrorNode } | null {
  const { $from, $to } = state.selection;
  if ($from.parent.type.name !== 'codeBlock' || !$from.sameParent($to)) {
    return null;
  }
  return { pos: $from.before(), node: $from.parent };
}

// A line break would end the fence line early and turn the rest of the info
// string into markdown outside the code block.
export function toInfoString(value: string | null | undefined): string | null {
  return value?.replace(/[\r\n]+/g, ' ') || null;
}

/**
 * Derives the highlight language the same way VFM does: remark splits the
 * info string at the first whitespace and decodes escapes and character
 * references in that word, then VFM strips the `:title` part
 * (`js:example.js`, `js\:example.js` → `js`). See @vivliostyle/vfm
 * lib/plugins/code.js.
 */
export function resolveVfmLanguage(
  infoString: string | null | undefined,
): string | null {
  const word = infoString?.match(/^[ \t]*([^ \t]+)/)?.[1];
  if (!word) {
    return null;
  }
  const language = decodeString(word);
  const match = language.match(/^(.+?):(.+)$/);
  return match ? match[1] : language;
}

interface MetaTitle {
  value: string;
  start: number;
  end: number;
}

const isBlank = (char: string | undefined) => char === ' ' || char === '\t';

/** The `title=…` or `title="…"` pairs of an info string's meta. */
function metaTitles(meta: string): MetaTitle[] {
  const titles: MetaTitle[] = [];
  const isKeyChar = (char: string | undefined) =>
    char !== undefined && char !== '"' && char !== '=' && !/\s/.test(char);
  let index = 0;
  while (index < meta.length) {
    if (!isKeyChar(meta[index])) {
      index++;
      continue;
    }
    const start = index;
    while (isKeyChar(meta[index])) {
      index++;
    }
    const key = meta.slice(start, index);
    if (meta[index] !== '=') {
      continue;
    }
    let value: string;
    let end: number;
    if (meta[index + 1] === '"') {
      const close = meta.indexOf('"', index + 2);
      if (close === -1) {
        continue;
      }
      value = meta.slice(index + 2, close);
      end = close + 1;
    } else {
      end = index + 1;
      while (
        end < meta.length &&
        meta[end] !== '"' &&
        !/\s/.test(meta[end] ?? '')
      ) {
        end++;
      }
      value = meta.slice(index + 1, end);
      if (!value) {
        continue;
      }
    }
    if (key === 'title') {
      titles.push({ value, start, end });
    }
    index = end;
  }
  return titles;
}

/** The indentation, first word, the blanks after it and the rest. */
function splitInfo(info: string | null | undefined) {
  const text = info ?? '';
  let index = 0;
  while (isBlank(text[index])) {
    index++;
  }
  const wordStart = index;
  while (index < text.length && !isBlank(text[index])) {
    index++;
  }
  const spaceStart = index;
  while (isBlank(text[index])) {
    index++;
  }
  return {
    indent: text.slice(0, wordStart),
    word: text.slice(wordStart, spaceStart),
    space: text.slice(spaceStart, index),
    meta: text.slice(index),
  };
}

/** The language and the title of `lang:title`, as VFM splits them. */
function languageTitle(
  word: string,
): { language: string; title: string } | null {
  const colon = word.indexOf(':', 1);
  return colon === -1 || colon === word.length - 1
    ? null
    : { language: word.slice(0, colon), title: word.slice(colon + 1) };
}

/**
 * The caption VFM puts in a figure around the code block: the title after
 * `:` in the language (`js:app.js`), or a `title` in the meta, which wins,
 * or one in its attributes, which wins over both.
 */
export function codeBlockCaption(
  infoString: string | null | undefined,
  attributes: Record<string, string> | null = null,
): string | null {
  const { word, meta } = splitInfo(infoString);
  if (typeof attributes?.title === 'string') {
    return attributes.title || null;
  }
  // VFM takes the value up to an `=` in it, quoted or not.
  const title = metaTitles(meta).at(-1);
  if (title) {
    return decodeString(title.value.split('=')[0] ?? '') || null;
  }
  return languageTitle(decodeString(word))?.title ?? null;
}

/**
 * The info string with the caption changed, in the form it is written in,
 * or null when it cannot be written so.
 */
export function withCodeBlockCaption(
  infoString: string | null | undefined,
  caption: string,
  attributes: Record<string, string> | null = null,
  {
    /** Adds a caption the info string lacks after the language, as `js:a`. */
    inLanguage = false,
  }: { inLanguage?: boolean } = {},
): string | null {
  if (/["\n\r]/.test(caption) || typeof attributes?.title === 'string') {
    return null;
  }
  const { indent, word, space, meta } = splitInfo(infoString);
  const titles = metaTitles(meta);
  const quoted = (value: string) =>
    /[\s]/.test(value) || !value ? `title="${value}"` : `title=${value}`;
  // VFM ends a title in the meta at `=`, so only the language holds one
  // with it, as `js:a=b`, where a title in the meta does not win over it.
  const bare = !/[\s\\&]/.test(caption);
  if (caption.includes('=') && (titles.length > 0 || !bare)) {
    return null;
  }
  if (titles.length > 0) {
    const last = titles[titles.length - 1];
    const next = caption
      ? `${meta.slice(0, last.start)}${quoted(caption)}${meta.slice(last.end)}`
      : `${meta.slice(0, last.start)}${meta.slice(last.end)}`.trim();
    return `${indent}${word}${next ? `${space || ' '}${next}` : ''}` || null;
  }
  const language = languageTitle(word)?.language;
  if (language !== undefined && (!caption || bare)) {
    const replaced = `${language}${caption ? `:${caption}` : ''}`;
    return `${indent}${replaced}${space}${meta}` || null;
  }
  if (!caption) {
    return infoString ?? null;
  }
  const lang = language ?? (word || 'text');
  if (caption.includes('=') || (inLanguage && bare)) {
    return `${indent}${lang}:${caption}${space}${meta}`;
  }
  return `${indent}${lang}${space || ' '}${meta ? `${meta} ` : ''}${quoted(caption)}`;
}

/** The info string with every caption VFM could read in it taken away. */
function withoutCaption(infoString: string): string {
  let info = infoString;
  // Each pass takes away the title that wins, uncovering the one before it.
  while (codeBlockCaption(info) !== null) {
    const next = withCodeBlockCaption(info, '') ?? '';
    if (next === info) {
      break;
    }
    info = next;
  }
  return info;
}

/** Takes the ranges out of the text along with the blanks before each. */
function withoutRanges(
  text: string,
  ranges: readonly { from: number; to: number }[],
): string {
  let result = text;
  for (const { from, to } of [...ranges].sort((a, b) => b.from - a.from)) {
    let start = from;
    while (isBlank(result[start - 1])) {
      start--;
    }
    result = result.slice(0, start) + result.slice(to);
  }
  return result.replace(/^[ \t]+/, '');
}

function sameAttributes(
  a: Record<string, string> | null,
  b: Record<string, string> | null,
): boolean {
  const entries = (attributes: Record<string, string> | null) =>
    JSON.stringify(Object.entries(attributes ?? {}).sort());
  return entries(a) === entries(b);
}

/** The info string with its attributes replaced, or null when they cannot be written. */
function withCodeBlockAttributes(
  infoString: string,
  attributes: Record<string, string>,
): string | null {
  const written =
    Object.keys(attributes).length > 0 ? formatAttributes(attributes) : '';
  if (written === null) {
    return null;
  }
  const found = findCodeBlockAttributes(infoString);
  if (found) {
    return written
      ? `${infoString.slice(0, found.from)}${written}${infoString.slice(found.to)}`
      : withoutRanges(infoString, [found]).trimEnd();
  }
  if (!written) {
    return infoString;
  }
  // Attributes in the first word are read as the language.
  const info = infoString.trimEnd();
  return splitInfo(info).word ? `${info} ${written}` : `text ${written}`;
}

/** An info string as the language, the caption and the attributes. */
export interface CodeBlockInfoParts {
  /**
   * The info string without its caption and attributes: the language and
   * any other meta.
   */
  language: string;
  caption: string;
  /** The attributes other than the title, which is the caption. */
  attributes: Record<string, string>;
}

export function splitCodeBlockInfo(
  infoString: string | null | undefined,
): CodeBlockInfoParts {
  const info = infoString ?? '';
  const found = findCodeBlockAttributes(info);
  const caption = codeBlockCaption(info, found?.attributes ?? null) ?? '';
  const { indent, word, space, meta } = splitInfo(info);
  const metaFrom = indent.length + word.length + space.length;
  const titles = metaTitles(meta).map(({ start, end }) => ({
    from: metaFrom + start,
    to: metaFrom + end,
  }));
  const languageEnd = indent.length + word.length;
  const languageTitleFrom = languageTitle(word)
    ? indent.length + word.indexOf(':', 1)
    : languageEnd;
  const ranges = [
    ...titles,
    ...(found ? [found] : []),
    { from: languageTitleFrom, to: languageEnd },
  ];
  const { title: _title, ...attributes } = found?.attributes ?? {};
  return {
    language: withoutRanges(info, ranges).trimEnd(),
    caption,
    attributes,
  };
}

/**
 * The info string with the parts changed, written as the info string writes
 * them where they did not change, or which part cannot be written.
 */
export function joinCodeBlockInfo(
  infoString: string | null | undefined,
  parts: CodeBlockInfoParts,
): { infoString: string } | { invalid: 'caption' | 'attributes' } {
  const initial = splitCodeBlockInfo(infoString);
  // Written anew with another language, a caption after the language stays
  // there.
  const { word, meta } = splitInfo(infoString);
  const inLanguage =
    languageTitle(word) !== null &&
    metaTitles(meta).length === 0 &&
    typeof codeBlockAttributes(infoString)?.title !== 'string';
  let info =
    parts.language === initial.language ? (infoString ?? '') : parts.language;
  const own = codeBlockAttributes(info);
  const ownTitle = typeof own?.title === 'string' ? own.title : undefined;
  let title = ownTitle;
  if (parts.caption !== (codeBlockCaption(info, own) ?? '')) {
    // VFM ends a quoted value at a quotation mark even after a backslash.
    if (parts.caption.includes('"')) {
      return { invalid: 'caption' };
    }
    const written =
      ownTitle === undefined && parts.caption
        ? withCodeBlockCaption(info, parts.caption, null, { inLanguage })
        : null;
    if (written === null) {
      info = withoutCaption(info);
      title = parts.caption || undefined;
    } else {
      info = written;
    }
  }
  const attributes =
    title === undefined ? parts.attributes : { ...parts.attributes, title };
  if (!sameAttributes(attributes, codeBlockAttributes(info))) {
    const written = withCodeBlockAttributes(info, attributes);
    if (written === null) {
      return { invalid: 'attributes' };
    }
    info = written;
  }
  return { infoString: info };
}

/**
 * Turns the textblock at the caret into a code block when it holds nothing
 * but an opening fence line, e.g. "```js title=a.js".
 */
export function convertFenceLine(
  state: EditorState,
  dispatch?: (tr: Transaction) => void,
): boolean {
  const { $from, empty } = state.selection;
  const { parent } = $from;
  const { codeBlock } = state.schema.nodes;
  if (
    !empty ||
    !codeBlock ||
    parent.type.spec.code ||
    $from.parentOffset !== parent.content.size ||
    parent.textContent.length !== parent.content.size
  ) {
    return false;
  }
  const match = parent.textContent.match(/^(`{3,}|~{3,})(.*)$/);
  // Markdown does not read a backtick fence with backticks in its info string
  // as a fence.
  if (!match || (match[1].startsWith('`') && match[2].includes('`'))) {
    return false;
  }
  const index = $from.index(-1);
  if (!$from.node(-1).canReplaceWith(index, index + 1, codeBlock)) {
    return false;
  }
  if (dispatch) {
    const start = $from.start();
    dispatch(
      state.tr
        .delete(start, $from.end())
        .setBlockType(start, start, codeBlock, {
          language: toInfoString(match[2].trim()),
        })
        .scrollIntoView(),
    );
  }
  return true;
}

// Has to run before the Enter handlers of lists, which would split the item
// holding the fence line instead.
const CodeFenceEnter = Extension.create({
  name: 'codeFenceEnter',
  priority: 1000,

  addKeyboardShortcuts() {
    return {
      Enter: () =>
        this.editor.commands.command(({ state, dispatch }) =>
          convertFenceLine(state, dispatch),
        ),
    };
  },
});

// Runs before the core keymap and the hard break's, which take these keys
// anywhere, and before the list item's.
const CodeBlockKeymap = Extension.create({
  name: 'codeBlockKeymap',
  priority: 1000,

  addKeyboardShortcuts() {
    return {
      'Shift-Enter': () =>
        findSelectedCodeBlock(this.editor.state) !== null &&
        this.editor.commands.newlineInCode(),
      'Mod-a': () =>
        this.editor.commands.command(({ state, tr, dispatch }) => {
          const block = findSelectedCodeBlock(state);
          if (!block) {
            return false;
          }
          const from = block.pos + 1;
          const to = from + block.node.content.size;
          if (state.selection.from === from && state.selection.to === to) {
            return false;
          }
          if (dispatch) {
            tr.setSelection(TextSelection.create(tr.doc, from, to));
          }
          return true;
        }),
    };
  },
});

// A code block that does not change stays the same node object, in later
// documents and in those Yjs builds anew, so its tokens are found once.
const tokensOfBlock = new WeakMap<ProseMirrorNode, readonly HighlightToken[]>();

/**
 * The tokens of a code block, at offsets from the start of its content, or
 * undefined until the highlighter has found them.
 */
function highlightTokens(
  node: ProseMirrorNode,
): readonly HighlightToken[] | undefined {
  return (
    tokensOfBlock.get(node) ??
    (resolveVfmLanguage(node.attrs.language) === null ? [] : undefined)
  );
}

/** What a highlight decoration was made for. */
interface HighlightSpec {
  block: ProseMirrorNode;
}

/** Code blocks at these positions are to be highlighted. */
interface HighlightRequest {
  positions: readonly number[];
}

/** Highlights the code blocks anew, in place of what they had. */
function highlightBlocks(
  decorations: DecorationSet,
  doc: ProseMirrorNode,
  blocks: ReadonlyMap<number, ProseMirrorNode>,
): DecorationSet {
  if (blocks.size === 0) {
    return decorations;
  }
  const stale: Decoration[] = [];
  const added: Decoration[] = [];
  for (const [pos, node] of blocks) {
    const tokens = highlightTokens(node);
    const language = resolveVfmLanguage(node.attrs.language);
    // Until the tokens of an edited block come, it keeps those it had, moved
    // with the edit, unless they were found in another language.
    stale.push(
      ...decorations.find(
        pos + 1,
        pos + node.nodeSize - 1,
        (spec: HighlightSpec) =>
          tokens !== undefined ||
          resolveVfmLanguage(spec.block.attrs.language) !== language,
      ),
    );
    for (const token of tokens ?? []) {
      added.push(
        Decoration.inline(
          pos + 1 + token.from,
          pos + 1 + token.to,
          { class: token.class },
          { block: node } satisfies HighlightSpec,
        ),
      );
    }
  }
  return decorations.remove(stale).add(doc, added);
}

/** The ranges of the transaction's document that its steps changed. */
function changedRanges(tr: Transaction): { from: number; to: number }[] {
  const ranges: { from: number; to: number }[] = [];
  tr.steps.forEach((step, index) => {
    const after = tr.mapping.slice(index + 1);
    if (step instanceof AttrStep) {
      const pos = after.map(step.pos, 1);
      ranges.push({ from: pos, to: pos + 1 });
      return;
    }
    step.getMap().forEach((_oldStart, _oldEnd, newStart, newEnd) => {
      ranges.push({ from: after.map(newStart, -1), to: after.map(newEnd, 1) });
    });
  });
  return ranges;
}

function isHighlighted(
  state: EditorState,
  key: PluginKey<DecorationSet>,
  pos: number,
  node: ProseMirrorNode,
): boolean {
  const tokens = highlightTokens(node);
  const decorations =
    key.getState(state)?.find(pos + 1, pos + node.nodeSize - 1) ?? [];
  return (
    tokens !== undefined &&
    decorations.length > 0 === tokens.length > 0 &&
    decorations.every(
      (decoration) => (decoration.spec as HighlightSpec).block === node,
    )
  );
}

// Code blocks are highlighted ahead of being scrolled to, as far as half a
// viewport, so that they are seldom seen without.
const AHEAD = '50% 0px';

/**
 * Asks for the code blocks of a view to be highlighted as they come into
 * view, and as they change while in view, in one transaction for those
 * that do so together.
 */
class Highlighter {
  private readonly observer: IntersectionObserver | null;
  private readonly blocks = new Map<Element, CodeBlockView>();
  private readonly requested = new Set<CodeBlockView>();
  // The views waiting for the tokens of a node, while they are being found.
  // A view replaced meanwhile by one showing the same node, as when the block
  // is moved, joins the wait instead of asking again.
  private readonly waiting = new WeakMap<ProseMirrorNode, Set<CodeBlockView>>();

  constructor(
    private readonly view: EditorView,
    private readonly key: PluginKey<DecorationSet>,
  ) {
    const Observer = view.dom.ownerDocument.defaultView?.IntersectionObserver;
    // Scroll containers clip what the root margin alone reaches.
    this.observer = Observer
      ? new Observer(
          (entries) => {
            for (const entry of entries) {
              this.blocks.get(entry.target)?.show(entry.isIntersecting);
            }
          },
          { rootMargin: AHEAD, scrollMargin: AHEAD },
        )
      : null;
  }

  observe(block: CodeBlockView): void {
    this.blocks.set(block.dom, block);
    if (this.observer) {
      this.observer.observe(block.dom);
    } else {
      block.show(true);
    }
  }

  unobserve(block: CodeBlockView): void {
    this.blocks.delete(block.dom);
    this.requested.delete(block);
    this.observer?.unobserve(block.dom);
  }

  request(block: CodeBlockView): void {
    if (this.requested.size === 0) {
      // The view may be in the middle of an update, which cannot dispatch.
      queueMicrotask(() => this.flush());
    }
    this.requested.add(block);
  }

  private flush(): void {
    if (this.view.isDestroyed) {
      this.requested.clear();
      return;
    }
    const blocks = [...this.requested];
    this.requested.clear();
    const { state } = this.view;
    const positions: number[] = [];
    for (const block of blocks) {
      const pos = block.getPos();
      const node = pos === undefined ? null : state.doc.nodeAt(pos);
      if (pos === undefined || node?.type !== block.node.type) {
        continue;
      }
      if (highlightTokens(node) === undefined) {
        this.findTokens(node, block);
      } else if (!isHighlighted(state, this.key, pos, node)) {
        positions.push(pos);
      }
    }
    if (positions.length > 0) {
      this.view.dispatch(
        state.tr.setMeta(this.key, { positions } satisfies HighlightRequest),
      );
    }
  }

  private findTokens(node: ProseMirrorNode, block: CodeBlockView): void {
    const language = resolveVfmLanguage(node.attrs.language);
    if (language === null) {
      return;
    }
    const waiting = this.waiting.get(node);
    if (waiting) {
      waiting.add(block);
      return;
    }
    this.waiting.set(node, new Set([block]));
    const highlighter = codeHighlighterOf(this.view.state);
    // A highlighter that throws, as when its worker cannot start, must not
    // leave the node waiting.
    Promise.resolve()
      .then(() => highlighter.highlight(node.textContent, language))
      .then(
        (tokens) => {
          tokensOfBlock.set(node, tokens);
          for (const block of this.waiting.get(node) ?? []) {
            if (this.blocks.get(block.dom) === block) {
              this.request(block);
            }
          }
        },
        (error: unknown) => console.error(error),
      )
      .finally(() => this.waiting.delete(node));
  }
}

/** Renders a code block as its schema does, and highlights it once in view. */
class CodeBlockView implements NodeView {
  readonly dom: HTMLElement;
  readonly contentDOM: HTMLElement | null;
  private visible = false;

  constructor(
    public node: ProseMirrorNode,
    view: EditorView,
    readonly getPos: () => number | undefined,
    private readonly highlighter: Highlighter,
  ) {
    const spec = node.type.spec.toDOM?.(node);
    if (!spec) {
      throw new Error(`${node.type.name} has no DOM`);
    }
    const rendered = DOMSerializer.renderSpec(view.dom.ownerDocument, spec);
    this.dom = rendered.dom as HTMLElement;
    this.contentDOM = (rendered.contentDOM as HTMLElement | undefined) ?? null;
    this.highlighter.observe(this);
  }

  show(visible: boolean): void {
    this.visible = visible;
    if (visible) {
      this.highlighter.request(this);
    }
  }

  update(node: ProseMirrorNode): boolean {
    if (!node.sameMarkup(this.node)) {
      return false;
    }
    this.node = node;
    if (this.visible) {
      this.highlighter.request(this);
    }
    return true;
  }

  destroy(): void {
    this.highlighter.unobserve(this);
  }
}

/**
 * Highlights a code block where it is in view, or where a change is inside
 * it, but not where it is loaded or pasted: a long document has many more
 * code blocks than are shown.
 */
function prismHighlightPlugin(nodeName: string) {
  const key = new PluginKey<DecorationSet>('prismHighlight');
  const highlighters = new WeakMap<EditorView, Highlighter>();
  const highlighterOf = (view: EditorView) => {
    let highlighter = highlighters.get(view);
    if (!highlighter) {
      highlighter = new Highlighter(view, key);
      highlighters.set(view, highlighter);
    }
    return highlighter;
  };

  const blocksIn = (
    doc: ProseMirrorNode,
    from: number,
    to: number,
    found: Map<number, ProseMirrorNode>,
  ) => {
    doc.nodesBetween(from, to, (node, pos) => {
      if (node.type.name === nodeName) {
        // A block wholly inside the change is new, unless it is one found
        // before, as when Yjs puts back the blocks it did not change.
        const inside = from <= pos && pos + node.nodeSize <= to;
        if (!inside || tokensOfBlock.has(node)) {
          found.set(pos, node);
        }
        return false;
      }
      return !node.isTextblock;
    });
  };

  return new Plugin<DecorationSet>({
    key,
    state: {
      init: (_, { doc }) => {
        const blocks = new Map<number, ProseMirrorNode>();
        blocksIn(doc, 0, doc.content.size, blocks);
        return highlightBlocks(DecorationSet.empty, doc, blocks);
      },
      apply: (tr, decorations) => {
        const blocks = new Map<number, ProseMirrorNode>();
        if (tr.docChanged) {
          for (const { from, to } of changedRanges(tr)) {
            blocksIn(tr.doc, from, to, blocks);
          }
        }
        const request: HighlightRequest | undefined = tr.getMeta(key);
        for (const pos of request?.positions ?? []) {
          const node = tr.doc.nodeAt(pos);
          if (node?.type.name === nodeName) {
            blocks.set(pos, node);
          }
        }
        return highlightBlocks(
          tr.docChanged ? decorations.map(tr.mapping, tr.doc) : decorations,
          tr.doc,
          blocks,
        );
      },
    },
    props: {
      decorations(state) {
        return this.getState(state);
      },
      nodeViews: {
        [nodeName]: (node, view, getPos) =>
          new CodeBlockView(node, view, getPos, highlighterOf(view)),
      },
    },
  });
}

/**
 * CodeBlock rendered to match VFM's output: `language-*` class on both
 * `<pre>` and `<code>` (falling back to `text`), plus Prism token spans
 * generated with the same refractor version VFM uses.
 */
export const CodeBlockPrism = CodeBlock.extend({
  addAttributes() {
    const parentAttributes: Record<string, Attribute | undefined> =
      this.parent?.() ?? {};
    const parseLanguageClass = parentAttributes.language?.parseHTML;
    return {
      // Holds the whole info string as written, like TipTap's own parser
      // does with marked's `lang`; the highlight language is its first word.
      language: {
        default: this.options.defaultLanguage,
        // The `language-*` class only names the highlight language, so copy
        // and paste keep the info string itself.
        parseHTML: (element) =>
          toInfoString(
            element.dataset.language ?? parseLanguageClass?.(element),
          ),
        renderHTML: ({ language }) =>
          language ? { 'data-language': language } : {},
      },
    };
  },

  addExtensions() {
    return [CodeFenceEnter, CodeBlockKeymap];
  },

  // The inherited rules convert on the first space after the fence, before
  // an info string with meta can be typed; Enter converts instead.
  addInputRules() {
    return [];
  },

  addCommands() {
    return {
      ...this.parent?.(),
      setCodeBlockInfo:
        (infoString, pos) =>
        ({ state, tr, dispatch }) => {
          const node = pos === undefined ? null : state.doc.nodeAt(pos);
          const block =
            pos === undefined
              ? findSelectedCodeBlock(state)
              : node?.type.name === 'codeBlock'
                ? { pos, node }
                : null;
          if (!block) {
            return false;
          }
          const language = toInfoString(infoString);
          if (dispatch && language !== block.node.attrs.language) {
            tr.setNodeMarkup(block.pos, undefined, {
              ...block.node.attrs,
              language,
            });
          }
          return true;
        },
      setCodeBlockCaption:
        (caption) =>
        ({ state, tr, dispatch }) => {
          const block = findSelectedCodeBlock(state);
          if (!block) {
            return false;
          }
          const info = withCodeBlockCaption(
            block.node.attrs.language,
            caption,
            codeBlockAttributes(block.node.attrs.language),
          );
          if (info === null && caption) {
            return false;
          }
          if (dispatch && info !== block.node.attrs.language) {
            tr.setNodeMarkup(block.pos, undefined, {
              ...block.node.attrs,
              language: toInfoString(info),
            });
          }
          return true;
        },
    };
  },

  // As VFM renders it: the attributes go on the code, and a caption makes a
  // figure around it.
  renderHTML({ node, HTMLAttributes }) {
    const language = resolveVfmLanguage(node.attrs.language) ?? 'text';
    const languageClass = `language-${language}`;
    const attributes = codeBlockAttributes(node.attrs.language);
    const rendered = renderedAttributes(attributes);
    delete rendered.title;
    const pre = [
      'pre',
      mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, {
        class: languageClass,
      }),
      [
        'code',
        {
          ...rendered,
          class: [languageClass, rendered.class].filter(Boolean).join(' '),
        },
        0,
      ],
    ] as const;
    const caption = codeBlockCaption(node.attrs.language, attributes);
    return caption
      ? [
          'figure',
          { class: languageClass },
          ['figcaption', { contenteditable: 'false' }, caption],
          pre,
        ]
      : pre;
  },

  addProseMirrorPlugins() {
    return [...(this.parent?.() ?? []), prismHighlightPlugin(this.name)];
  },

  addKeyboardShortcuts() {
    return {
      ...this.parent?.(),
      // The inherited handler clears the node, which also lifts it out of
      // every list and quote around it.
      Backspace: () => {
        const { empty, $anchor } = this.editor.state.selection;
        if (
          !empty ||
          $anchor.parent.type !== this.type ||
          ($anchor.pos !== 1 && $anchor.parent.content.size > 0)
        ) {
          return false;
        }
        return this.editor.commands.setBlockFormat('paragraph');
      },
    };
  },
});
