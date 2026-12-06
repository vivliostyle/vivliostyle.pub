import { Extension, isMacOS } from '@tiptap/core';
import {
  type EditorState,
  Plugin,
  PluginKey,
  type Transaction,
} from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';

interface TabFocusState {
  /** Tab and Shift-Tab move focus until the mode is toggled off. */
  mode: boolean;
  /** The last key pressed was an Escape nothing else handled. */
  escaped: boolean;
}

const tabFocusKey = new PluginKey<TabFocusState>('tabFocus');

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    tabFocus: {
      /** Switches whether Tab and Shift-Tab move focus out of the editor. */
      toggleTabFocusMode: () => ReturnType;
    };
  }
}

/** The key that toggles the tab focus mode, as CodeMirror binds it. */
export const TAB_FOCUS_MODE_SHORTCUT = isMacOS() ? 'Shift-Alt-m' : 'Ctrl-m';

/** Whether the tab focus mode is on. */
export function isTabFocusMode(state: EditorState): boolean {
  return tabFocusKey.getState(state)?.mode ?? false;
}

/**
 * Whether Tab and Shift-Tab are left to the browser, which moves focus out of
 * the editor: in the tab focus mode, and right after an Escape that nothing
 * else handled. No other handler sees them then.
 */
export function tabMovesFocus(state: EditorState): boolean {
  const value = tabFocusKey.getState(state);
  return Boolean(value?.mode || value?.escaped);
}

const MODIFIER_KEYS = new Set([
  'Shift',
  'Control',
  'Alt',
  'AltGraph',
  'Meta',
  'CapsLock',
]);

function update(tr: Transaction, change: Partial<TabFocusState>): Transaction {
  return tr.setMeta(tabFocusKey, change);
}

function clearEscape(view: EditorView): void {
  if (tabFocusKey.getState(view.state)?.escaped) {
    view.dispatch(update(view.state.tr, { escaped: false }));
  }
}

/**
 * Notes an Escape that reaches the end of the editor's key handlers. Menus
 * that close on Escape take it before, so closing one does not count. A
 * listener outside the editor's plugins that handles it, such as a toolbar's
 * on the editor's element, has to prevent its default in the capture phase.
 */
const TabFocusEscape = Extension.create({
  name: 'tabFocusEscape',

  // The lowest priority Tiptap keeps: it reads 0 as the default.
  priority: 1,

  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          handleKeyDown(view, event) {
            if (
              event.key === 'Escape' &&
              !event.defaultPrevented &&
              !tabFocusKey.getState(view.state)?.escaped
            ) {
              view.dispatch(update(view.state.tr, { escaped: true }));
            }
            return false;
          },
        },
      }),
    ];
  },
});

/**
 * Gives keyboard users a way out of an editor whose Tab edits the document,
 * as CodeMirror does: Tab and Shift-Tab right after an Escape, and in a mode
 * toggled with Ctrl-M (Shift-Alt-M on macOS), move focus instead.
 */
export const TabFocus = Extension.create({
  name: 'tabFocus',

  // Leaving Tab to the browser takes running before any other handler.
  priority: 10000,

  addExtensions() {
    return [TabFocusEscape];
  },

  addCommands() {
    return {
      toggleTabFocusMode:
        () =>
        ({ state, tr, dispatch }) => {
          if (dispatch) {
            update(tr, { mode: !isTabFocusMode(state), escaped: false });
          }
          return true;
        },
    };
  },

  addKeyboardShortcuts() {
    return {
      [TAB_FOCUS_MODE_SHORTCUT]: () =>
        this.editor.commands.toggleTabFocusMode(),
    };
  },

  addProseMirrorPlugins() {
    return [
      new Plugin<TabFocusState>({
        key: tabFocusKey,
        state: {
          init: () => ({ mode: false, escaped: false }),
          apply: (tr, value) => {
            const change = tr.getMeta(tabFocusKey) as
              | Partial<TabFocusState>
              | undefined;
            return change ? { ...value, ...change } : value;
          },
        },
        props: {
          handleDOMEvents: {
            // Returning true keeps the view and every plugin after this one
            // from handling the key, without preventing its default.
            keydown(view, event) {
              const composing =
                view.composing || event.isComposing || event.keyCode === 229;
              if (
                event.key === 'Tab' &&
                !event.altKey &&
                !event.ctrlKey &&
                !event.metaKey &&
                !composing &&
                tabMovesFocus(view.state)
              ) {
                return true;
              }
              if (event.key !== 'Escape' && !MODIFIER_KEYS.has(event.key)) {
                clearEscape(view);
              }
              return false;
            },
            mousedown(view) {
              clearEscape(view);
              return false;
            },
            focus(view) {
              clearEscape(view);
              return false;
            },
            blur(view) {
              clearEscape(view);
              return false;
            },
          },
        },
      }),
    ];
  },
});
