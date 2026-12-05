// @vitest-environment happy-dom

import { Editor } from '@tiptap/core';
import { Collaboration } from '@tiptap/extension-collaboration';
import type { DecorationSet } from '@tiptap/pm/view';
import { yUndoPluginKey } from '@tiptap/y-tiptap';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';

import { loadMarkdown } from '../testing/editor-io';
import {
  type CodeHighlighter,
  CodeHighlighting,
  type HighlightToken,
  highlightLanguages,
  PubExtensions,
} from './index';
import { highlightTokens } from './refractor-highlight';

/** Reports intersections only when the test says a block is in view. */
class FakeIntersectionObserver {
  static current: FakeIntersectionObserver[] = [];
  readonly targets = new Set<Element>();

  constructor(
    private readonly callback: (
      entries: { target: Element; isIntersecting: boolean }[],
    ) => void,
  ) {
    FakeIntersectionObserver.current.push(this);
  }

  observe(target: Element) {
    this.targets.add(target);
  }

  unobserve(target: Element) {
    this.targets.delete(target);
  }

  disconnect() {
    this.targets.clear();
  }

  static show(elements: Element[], isIntersecting = true) {
    for (const observer of FakeIntersectionObserver.current) {
      const entries = elements
        .filter((target) => observer.targets.has(target))
        .map((target) => ({ target, isIntersecting }));
      if (entries.length > 0) {
        observer.callback(entries);
      }
    }
  }
}

const window = document.defaultView as unknown as Record<string, unknown>;
const original = window.IntersectionObserver;

beforeEach(() => {
  FakeIntersectionObserver.current = [];
  window.IntersectionObserver = FakeIntersectionObserver;
});

let editor: Editor | undefined;
const others: Editor[] = [];

afterEach(() => {
  editor?.destroy();
  editor = undefined;
  for (const other of others.splice(0)) {
    other.destroy();
  }
  window.IntersectionObserver = original;
});

/** Answers only when the test says so, as a worker would some time later. */
class DeferredHighlighter implements CodeHighlighter {
  readonly pending: {
    code: string;
    resolve: (tokens: HighlightToken[]) => void;
    language: string;
  }[] = [];

  highlight(code: string, language: string): Promise<HighlightToken[]> {
    return new Promise((resolve) =>
      this.pending.push({ code, language, resolve }),
    );
  }

  async listLanguages(): Promise<string[]> {
    return ['javascript', 'js'];
  }

  /** Answers the requests made so far, or as many of them as given. */
  async answer(count = this.pending.length): Promise<void> {
    for (const { code, language, resolve } of this.pending.splice(0, count)) {
      resolve(highlightTokens(code, language));
    }
    await settle();
  }
}

let highlighter: DeferredHighlighter;

beforeEach(() => {
  highlighter = new DeferredHighlighter();
});

function mount(ydoc?: Y.Doc, given: CodeHighlighter | null = highlighter) {
  const element = document.createElement('div');
  document.body.append(element);
  editor = new Editor({
    element,
    extensions: [
      PubExtensions.configure({}),
      ...(given ? [CodeHighlighting.configure({ highlighter: given })] : []),
      ...(ydoc ? [Collaboration.configure({ document: ydoc })] : []),
    ],
  });
  return editor;
}

/** The highlighted text of each code block, in order. */
function highlighted(editor: Editor): string[][] {
  const plugin = editor.state.plugins.find((p) =>
    (p as unknown as { key: string }).key.startsWith('prismHighlight'),
  );
  const decorations: DecorationSet = plugin?.getState(editor.state);
  const blocks: string[][] = [];
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === 'codeBlock') {
      blocks.push(
        decorations
          .find(pos + 1, pos + node.nodeSize - 1)
          .map((d) => editor.state.doc.textBetween(d.from, d.to)),
      );
      return false;
    }
    return true;
  });
  return blocks;
}

function codeBlockElements(editor: Editor): Element[] {
  return [...editor.view.dom.querySelectorAll('pre')];
}

const settle = () => new Promise<void>((resolve) => setTimeout(resolve));

const markdown = [
  '```js',
  'const a = 1;',
  '```',
  '',
  'between',
  '',
  '```js',
  'let b = 2;',
  '```',
  '',
].join('\n');

/** Shows every code block and highlights them. */
async function showAll(editor: Editor): Promise<void> {
  FakeIntersectionObserver.show(codeBlockElements(editor));
  await settle();
  await highlighter.answer();
}

describe('code block highlighting', () => {
  it('waits for a loaded code block to come into view', async () => {
    const editor = mount();
    loadMarkdown(editor, markdown);
    await settle();
    expect(highlighter.pending).toEqual([]);
    expect(highlighted(editor)).toEqual([[], []]);

    const [first, second] = codeBlockElements(editor);
    FakeIntersectionObserver.show([second]);
    await settle();
    expect(highlighter.pending.map(({ code }) => code)).toEqual(['let b = 2;']);
    await highlighter.answer();
    expect(highlighted(editor)[0]).toEqual([]);
    expect(highlighted(editor)[1]).toContain('let');
    expect(first.querySelector('.token')).toBeNull();
    expect(second.querySelector('.token.keyword')?.textContent).toBe('let');
  });

  it('keeps the tokens of an edited code block until its new ones come', async () => {
    const editor = mount();
    loadMarkdown(editor, markdown);
    await showAll(editor);

    editor.commands.insertContentAt(1, 'var ');
    expect(highlighted(editor)[0]).toContain('const');
    expect(highlighted(editor)[0]).not.toContain('var');

    await settle();
    await highlighter.answer();
    expect(highlighted(editor)[0]).toEqual(
      expect.arrayContaining(['var', 'const']),
    );
  });

  it('drops tokens that come for content edited since', async () => {
    const editor = mount();
    loadMarkdown(editor, markdown);
    await showAll(editor);

    editor.commands.insertContentAt(1, 'var ');
    await settle();
    editor.commands.insertContentAt(1, 'let ');
    await settle();
    expect(highlighter.pending.map(({ code }) => code)).toEqual([
      'var const a = 1;',
      'let var const a = 1;',
    ]);

    await highlighter.answer(1);
    expect(highlighted(editor)[0]).not.toContain('var');
    await highlighter.answer();
    expect(highlighted(editor)[0]).toEqual(
      expect.arrayContaining(['let', 'var', 'const']),
    );
  });

  it('highlights a code block whose view is made anew while its tokens are found', async () => {
    const editor = mount();
    loadMarkdown(editor, markdown);
    const [first] = codeBlockElements(editor);
    FakeIntersectionObserver.show([first]);
    await settle();
    expect(highlighter.pending).toHaveLength(1);

    editor.chain().setTextSelection(2).wrapIn('blockquote').run();
    const [moved] = codeBlockElements(editor);
    expect(moved).not.toBe(first);
    FakeIntersectionObserver.show([moved]);
    await settle();
    expect(highlighter.pending).toHaveLength(1);

    await highlighter.answer();
    expect(highlighted(editor)[0]).toContain('const');
    expect(moved.querySelector('.token.keyword')?.textContent).toBe('const');
  });

  it('highlights a code block that changes out of view when it comes into view', async () => {
    const editor = mount();
    loadMarkdown(editor, markdown);
    await showAll(editor);
    FakeIntersectionObserver.show(codeBlockElements(editor), false);

    editor.commands.setCodeBlockInfo('text', 0);
    expect(highlighted(editor)[0]).toEqual([]);
    editor.commands.setCodeBlockInfo('js', 0);
    await settle();
    expect(highlighted(editor)[0]).toEqual([]);

    await showAll(editor);
    expect(highlighted(editor)[0]).toContain('const');
  });

  it('takes off a highlight changed by an attribute step out of view', async () => {
    const editor = mount();
    loadMarkdown(editor, markdown);
    await showAll(editor);
    FakeIntersectionObserver.show(codeBlockElements(editor), false);

    editor.view.dispatch(
      editor.state.tr.setNodeAttribute(0, 'language', 'text'),
    );
    expect(highlighted(editor)[0]).toEqual([]);
  });

  /** Two editors on Y.Docs that pass their changes to each other. */
  function collaborate(): { local: Editor; remote: Editor } {
    const localDoc = new Y.Doc();
    const remoteDoc = new Y.Doc();
    localDoc.on('update', (update, origin) => {
      if (origin !== 'remote') Y.applyUpdate(remoteDoc, update, 'local');
    });
    remoteDoc.on('update', (update, origin) => {
      if (origin !== 'local') Y.applyUpdate(localDoc, update, 'remote');
    });
    const remote = mount(remoteDoc);
    others.push(remote);
    const local = mount(localDoc);
    loadMarkdown(local, markdown);
    return { local, remote };
  }

  it('keeps the highlighting of the code blocks Yjs builds the document with again', async () => {
    const { local, remote } = collaborate();
    await showAll(local);
    const before = highlighted(local);
    expect(before[0]).toContain('const');

    // Yjs puts a remote change in by replacing the whole document.
    const between = remote.state.doc.child(1);
    remote.commands.insertContentAt(
      remote.state.doc.child(0).nodeSize + between.nodeSize - 1,
      '!',
    );
    expect(local.state.doc.child(1).textContent).toBe('between!');
    expect(highlighted(local)).toEqual(before);
    await settle();
    expect(highlighter.pending).toEqual([]);
  });

  it('highlights a code block in view that Yjs builds anew', async () => {
    const { local, remote } = collaborate();
    await showAll(local);

    remote.commands.insertContentAt(1, 'var ');
    expect(local.state.doc.child(0).textContent).toBe('var const a = 1;');
    await settle();
    await highlighter.answer();
    expect(highlighted(local)[0]).toEqual(
      expect.arrayContaining(['var', 'const']),
    );
  });

  it('leaves what Yjs undoes together as it was', async () => {
    const editor = mount(new Y.Doc());
    loadMarkdown(editor, markdown);
    yUndoPluginKey.getState(editor.state)?.undoManager.stopCapturing();
    const end = editor.state.doc.child(0).nodeSize + 8;

    editor.commands.insertContentAt(end, 'x');
    await showAll(editor);
    expect(highlighted(editor)[0]).toContain('const');
    editor.commands.insertContentAt(end + 1, 'y');
    editor.commands.undo();
    expect(editor.state.doc.child(1).textContent).toBe('between');
  });

  it('lists the languages of the highlighter it is given', async () => {
    const editor = mount();
    expect(await highlightLanguages(editor.state)).toEqual([
      'javascript',
      'js',
    ]);
  });
});

describe('without a highlighter given', () => {
  it('highlights in the same thread', async () => {
    const editor = mount(undefined, null);
    loadMarkdown(editor, markdown);
    FakeIntersectionObserver.show(codeBlockElements(editor));
    await vi.waitFor(() => {
      expect(highlighted(editor)[0]).toContain('const');
    });
    expect(await highlightLanguages(editor.state)).toContain('javascript');
  });
});
