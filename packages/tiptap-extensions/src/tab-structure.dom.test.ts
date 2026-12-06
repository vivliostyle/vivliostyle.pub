// @vitest-environment happy-dom

import { Editor, Extension } from '@tiptap/core';
import { afterEach, describe, expect, it } from 'vitest';

import { loadMarkdown } from '../testing/editor-io';
import { PubExtensions } from './index';
import {
  currentNotations,
  getMarkdown,
  setDocumentNotations,
} from './markdown/extension';

let menuOpen = false;

// Stands for a menu open in the editor, as the trigger menu, which takes Tab.
const Menu = Extension.create({
  name: 'menu',
  addKeyboardShortcuts() {
    return { Tab: () => menuOpen };
  },
});

let editor: Editor;
let element: HTMLElement;

function setup(markdown: string): void {
  element = document.createElement('div');
  document.body.append(element);
  menuOpen = false;
  editor = new Editor({
    element,
    extensions: [PubExtensions.configure({}), Menu],
  });
  loadMarkdown(editor, markdown);
  editor.commands.setTextSelection(editor.state.doc.content.size - 1);
}

afterEach(() => {
  editor.destroy();
  element.remove();
});

function tab(init: KeyboardEventInit & { keyCode?: number } = {}) {
  const event = new KeyboardEvent('keydown', {
    key: 'Tab',
    bubbles: true,
    cancelable: true,
    ...init,
  });
  Object.defineProperty(event, 'keyCode', { value: init.keyCode ?? 9 });
  editor.view.dom.dispatchEvent(event);
  return event;
}

function recordWithout(name: string): void {
  setDocumentNotations(
    editor,
    currentNotations(editor)
      .split(' ')
      .filter((entry) => entry.split('@')[0] !== name)
      .join(' '),
  );
}

describe('Tab', () => {
  it('is taken where it changes nothing', () => {
    setup('a\n\nb');
    expect(tab().defaultPrevented).toBe(true);
    expect(getMarkdown(editor)).toBe('a\n\nb');
  });

  it('is left to the composition while text is composed', () => {
    setup('## A');
    const event = tab({ isComposing: true, keyCode: 229 });
    expect(event.defaultPrevented).toBe(false);
    expect(getMarkdown(editor)).toBe('## A');
  });

  it('is left alone in an editor that cannot be edited', () => {
    setup('## A');
    editor.setEditable(false);
    expect(tab().defaultPrevented).toBe(false);
    expect(getMarkdown(editor)).toBe('## A');
  });

  it('is not taken with Ctrl', () => {
    setup('## A');
    expect(tab({ ctrlKey: true }).defaultPrevented).toBe(false);
    expect(getMarkdown(editor)).toBe('## A');
  });

  it('is the open menu’s first', () => {
    setup('## A');
    menuOpen = true;
    expect(tab().defaultPrevented).toBe(true);
    expect(getMarkdown(editor)).toBe('## A');
  });
});

describe('in a document recorded without the syntax', () => {
  it('changes no heading', () => {
    setup('## A');
    recordWithout('heading');
    expect(editor.can().demoteHeadings()).toBe(false);
    expect(tab().defaultPrevented).toBe(true);
  });

  it('puts nothing in a quote', () => {
    setup('> a\n\nb');
    expect(editor.can().sinkBlocks()).toBe(true);
    recordWithout('blockquote');
    expect(editor.can().sinkBlocks()).toBe(false);
  });

  it('takes nothing out of a list item', () => {
    setup('- a\n\n  b');
    expect(editor.can().liftBlocks()).toBe(true);
    recordWithout('list');
    expect(editor.can().liftBlocks()).toBe(false);
  });
});
