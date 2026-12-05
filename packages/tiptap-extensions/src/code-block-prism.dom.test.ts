// @vitest-environment happy-dom

import { Editor } from '@tiptap/core';
import { Collaboration } from '@tiptap/extension-collaboration';
import type { DecorationSet } from '@tiptap/pm/view';
import { yUndoPluginKey } from '@tiptap/y-tiptap';
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import * as Y from 'yjs';

import { loadMarkdown } from '../testing/editor-io';
import { loadHighlightLanguages, PubExtensions } from './index';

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

function mount(ydoc?: Y.Doc): Editor {
  const element = document.createElement('div');
  document.body.append(element);
  editor = new Editor({
    element,
    extensions: [
      PubExtensions.configure({}),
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

const flush = () => new Promise<void>((resolve) => queueMicrotask(resolve));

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

describe('code block highlighting', () => {
  beforeAll(async () => {
    await loadHighlightLanguages();
  });

  it('waits for a loaded code block to come into view', async () => {
    const editor = mount();
    loadMarkdown(editor, markdown);
    expect(highlighted(editor)).toEqual([[], []]);

    const [first, second] = codeBlockElements(editor);
    FakeIntersectionObserver.show([second]);
    await flush();
    expect(highlighted(editor)[0]).toEqual([]);
    expect(highlighted(editor)[1]).toContain('let');
    expect(first.querySelector('.token')).toBeNull();
    expect(second.querySelector('.token.keyword')?.textContent).toBe('let');
  });

  it('highlights a code block anew as it is edited', async () => {
    const editor = mount();
    loadMarkdown(editor, markdown);
    FakeIntersectionObserver.show(codeBlockElements(editor));
    await flush();

    editor.commands.insertContentAt(1, 'var ');
    expect(highlighted(editor)[0]).toEqual(
      expect.arrayContaining(['var', 'const']),
    );
  });

  it('highlights a code block that changes out of view when it comes into view', async () => {
    const editor = mount();
    loadMarkdown(editor, markdown);
    const [first] = codeBlockElements(editor);
    FakeIntersectionObserver.show([first]);
    await flush();
    FakeIntersectionObserver.show([first], false);

    editor.commands.setCodeBlockInfo('text', 0);
    expect(highlighted(editor)[0]).toEqual([]);
    editor.commands.setCodeBlockInfo('js', 0);
    expect(highlighted(editor)[0]).toContain('const');
  });

  it('takes off a highlight changed by an attribute step out of view', async () => {
    const editor = mount();
    loadMarkdown(editor, markdown);
    FakeIntersectionObserver.show(codeBlockElements(editor));
    await flush();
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
    FakeIntersectionObserver.show(codeBlockElements(local));
    await flush();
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
  });

  it('highlights a code block in view that Yjs builds anew', async () => {
    const { local, remote } = collaborate();
    FakeIntersectionObserver.show(codeBlockElements(local));
    await flush();

    remote.commands.insertContentAt(1, 'var ');
    expect(local.state.doc.child(0).textContent).toBe('var const a = 1;');
    await flush();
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
    FakeIntersectionObserver.show(codeBlockElements(editor));
    await flush();
    expect(highlighted(editor)[0]).toContain('const');
    editor.commands.insertContentAt(end + 1, 'y');
    editor.commands.undo();
    expect(editor.state.doc.child(1).textContent).toBe('between');
  });
});

describe('loading the highlighter', () => {
  it('loads it once a code block with a language comes into view', async () => {
    // Fresh modules, in which nothing has loaded refractor yet.
    vi.resetModules();
    const { PubExtensions } = await import('./index');
    const { loadMarkdown } = await import('../testing/editor-io');
    const { loadHighlightLanguages } = await import('./code-block-prism');
    const element = document.createElement('div');
    document.body.append(element);
    editor = new Editor({ element, extensions: [PubExtensions.configure({})] });
    loadMarkdown(editor, markdown);

    // Typed into before it is loaded, a code block is highlighted once it is.
    editor.commands.insertContentAt(1, 'var ');
    expect(highlighted(editor)).toEqual([[], []]);
    FakeIntersectionObserver.show(codeBlockElements(editor).slice(0, 1));
    await flush();
    expect(highlighted(editor)).toEqual([[], []]);

    await loadHighlightLanguages();
    await flush();
    expect(highlighted(editor)[0]).toEqual(
      expect.arrayContaining(['var', 'const']),
    );
    expect(highlighted(editor)[1]).toEqual([]);
  });
});
