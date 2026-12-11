// @vitest-environment happy-dom

import { Editor, Extension } from '@tiptap/core';
import { Plugin } from '@tiptap/pm/state';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { loadMarkdown } from '../testing/editor-io';
import { PubExtensions } from './index';
import {
  isTabFocusMode,
  TAB_FOCUS_MODE_SHORTCUT,
  tabMovesFocus,
} from './tab-focus';

let menuOpen = false;
let seen: KeyboardEvent[] = [];

// Stands for the editor's other key handlers, and for a menu that closes on
// Escape as the trigger menu does.
const OtherHandlers = Extension.create({
  name: 'otherHandlers',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          handleDOMEvents: {
            keydown: (_view, event) => {
              seen.push(event);
              return false;
            },
          },
          handleKeyDown: (_view, event) => event.key === 'Escape' && menuOpen,
        },
      }),
    ];
  },
});

let editor: Editor;
let element: HTMLElement;

beforeEach(() => {
  element = document.createElement('div');
  document.body.append(element);
  menuOpen = false;
  seen = [];
  editor = new Editor({
    element,
    extensions: [PubExtensions.configure({}), OtherHandlers],
  });
  loadMarkdown(editor, '- a\n- b');
  editor.commands.setTextSelection(editor.state.doc.content.size - 3);
});

afterEach(() => {
  editor.destroy();
  element.remove();
});

function keydown(
  key: string,
  init: KeyboardEventInit & { keyCode?: number } = {},
): KeyboardEvent {
  const event = new KeyboardEvent('keydown', {
    key,
    bubbles: true,
    cancelable: true,
    ...init,
  });
  if (init.keyCode !== undefined) {
    Object.defineProperty(event, 'keyCode', { value: init.keyCode });
  }
  editor.view.dom.dispatchEvent(event);
  return event;
}

const pressEscape = () => keydown('Escape', { keyCode: 27 });
const tab = (init: KeyboardEventInit & { keyCode?: number } = {}) =>
  keydown('Tab', { keyCode: 9, ...init });

function leftToBrowser(event: KeyboardEvent): boolean {
  return !event.defaultPrevented && !seen.includes(event);
}

describe('Tab right after Escape', () => {
  it('is left to the browser', () => {
    pressEscape();
    expect(leftToBrowser(tab())).toBe(true);
    expect(editor.getJSON().content?.[0]?.content).toHaveLength(2);
  });

  it('is left to the browser with Shift too', () => {
    pressEscape();
    expect(leftToBrowser(tab({ shiftKey: true }))).toBe(true);
  });

  it('is the editor’s once Escape has closed a menu', () => {
    menuOpen = true;
    pressEscape();
    expect(tabMovesFocus(editor.state)).toBe(false);
  });

  it('is the editor’s once a listener has handled Escape before it', () => {
    const handle = (event: KeyboardEvent) => event.preventDefault();
    editor.view.dom.addEventListener('keydown', handle, { capture: true });
    pressEscape();
    editor.view.dom.removeEventListener('keydown', handle, { capture: true });
    expect(tabMovesFocus(editor.state)).toBe(false);
  });

  it('is the editor’s while text is composed', () => {
    pressEscape();
    expect(leftToBrowser(tab({ isComposing: true, keyCode: 229 }))).toBe(false);
  });

  it('is not Tab held with Ctrl', () => {
    pressEscape();
    expect(leftToBrowser(tab({ ctrlKey: true }))).toBe(false);
  });
});

describe('the state after Escape', () => {
  it('stays over Shift held for Shift-Tab and another Escape', () => {
    pressEscape();
    keydown('Shift', { shiftKey: true });
    pressEscape();
    expect(tabMovesFocus(editor.state)).toBe(true);
  });

  it('ends with another key', () => {
    pressEscape();
    keydown('a', { keyCode: 65 });
    expect(tabMovesFocus(editor.state)).toBe(false);
  });

  it('ends with a click', () => {
    pressEscape();
    editor.view.dom.dispatchEvent(
      new MouseEvent('mousedown', { bubbles: true }),
    );
    expect(tabMovesFocus(editor.state)).toBe(false);
  });

  it('ends when focus moves', () => {
    pressEscape();
    editor.view.dom.dispatchEvent(new FocusEvent('blur'));
    expect(tabMovesFocus(editor.state)).toBe(false);
  });
});

describe('the tab focus mode', () => {
  it('is toggled by its shortcut', () => {
    const parts = TAB_FOCUS_MODE_SHORTCUT.split('-');
    const letter = parts.at(-1) ?? '';
    const shiftKey = parts.includes('Shift');
    const press = () =>
      keydown(shiftKey ? letter.toUpperCase() : letter, {
        keyCode: letter.toUpperCase().charCodeAt(0),
        shiftKey,
        altKey: parts.includes('Alt'),
        ctrlKey: parts.includes('Ctrl'),
      });
    press();
    expect(isTabFocusMode(editor.state)).toBe(true);
    press();
    expect(isTabFocusMode(editor.state)).toBe(false);
  });

  it('leaves Tab to the browser until it is toggled off', () => {
    editor.commands.toggleTabFocusMode();
    keydown('a', { keyCode: 65 });
    expect(leftToBrowser(tab())).toBe(true);
    expect(leftToBrowser(tab({ shiftKey: true }))).toBe(true);
    editor.commands.toggleTabFocusMode();
    expect(leftToBrowser(tab())).toBe(false);
  });
});
