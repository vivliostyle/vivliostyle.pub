import { Plugin, PluginKey } from '@tiptap/pm/state';
import { useCurrentEditor, useEditorState } from '@tiptap/react';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

import { isTabFocusMode, TAB_FOCUS_MODE_SHORTCUT } from '@v/tiptap-extensions';
import { m } from '../../generated/paraglide/messages';
import { speakShortcut } from '../../libs/editor/menu/shortcut';

const describedByKey = new PluginKey('keyboardHelp');

/**
 * Tells screen reader users what Tab does in the editor and how to leave it.
 * Has to be in the shadow root the editor is in, where its id is looked up.
 */
export function KeyboardHelp() {
  const { editor } = useCurrentEditor();
  const id = useId();

  useLayoutEffect(() => {
    if (!editor || editor.isDestroyed) {
      return;
    }
    editor.registerPlugin(
      new Plugin({
        key: describedByKey,
        props: { attributes: { 'aria-describedby': id } },
      }),
    );
    return () => {
      if (!editor.isDestroyed) {
        editor.unregisterPlugin(describedByKey);
      }
    };
  }, [editor, id]);

  return (
    <p id={id} hidden>
      {m.content_editor_keyboard_help({
        shortcut: speakShortcut(TAB_FOCUS_MODE_SHORTCUT),
      })}
    </p>
  );
}

/** Reads out the tab focus mode when it is switched. */
export function TabFocusAnnouncer() {
  const { editor } = useCurrentEditor();
  const mode = useEditorState({
    editor,
    selector: ({ editor }) => (editor ? isTabFocusMode(editor.state) : false),
  });
  const previous = useRef({ editor, mode });
  const [message, setMessage] = useState('');

  useEffect(() => {
    const switched =
      editor === previous.current.editor && mode !== previous.current.mode;
    previous.current = { editor, mode };
    if (!switched) {
      return;
    }
    setMessage(
      mode
        ? m.content_editor_tab_focus_mode_on()
        : m.content_editor_tab_focus_mode_off(),
    );
  }, [editor, mode]);

  return (
    <div role="status" className="sr-only">
      {message}
    </div>
  );
}
