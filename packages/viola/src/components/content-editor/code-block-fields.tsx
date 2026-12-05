import {
  autoUpdate,
  flip,
  offset,
  shift,
  size,
  useFloating,
} from '@floating-ui/react-dom';
import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import type React from 'react';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

import {
  findSelectedCodeBlock,
  highlightLanguages,
} from '@v/tiptap-extensions';
import { cn } from '@v/ui/lib/utils';
import { m } from '../../generated/paraglide/messages';
import {
  languageRange,
  replaceLanguage,
  suggestLanguages,
} from '../../libs/editor/code-block-language';
import {
  codeBlockFields,
  type CodeBlockFields as Fields,
  openCodeBlockForm,
  sortCodeBlockFields,
} from '../../libs/editor/menu/forms';
import type { EditorMenuControlProps } from '../../libs/editor/menu/types';
import { scrollOptionIntoView } from '../../libs/scroll-option-into-view';
import { FittingInput } from './fitting-input';

type ListMode = 'closed' | 'typing' | 'browsing';

const sameFields = (a: Fields, b: Fields) =>
  a.language === b.language &&
  a.caption === b.caption &&
  a.attributes === b.attributes;

/** The language, caption and attributes of the code block holding the selection. */
export function CodeBlockFields({ editor }: EditorMenuControlProps) {
  const block = useEditorState({
    editor,
    selector: ({ editor }) => {
      const block = findSelectedCodeBlock(editor.state);
      return block
        ? {
            pos: block.pos,
            info: block.node.attrs.language ?? null,
          }
        : null;
    },
  });
  if (!block) {
    return null;
  }
  return (
    <CodeBlockForm
      key={block.pos}
      editor={editor}
      pos={block.pos}
      info={block.info}
    />
  );
}

function CodeBlockForm({
  editor,
  pos,
  info,
}: {
  editor: Editor;
  pos: number;
  info: string | null;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  // Refs as well as state: focusing the editor blurs the fields, which
  // applies them before React renders what was just set.
  const baseRef = useRef(info);
  const fieldsRef = useRef(codeBlockFields(info));
  const [fields, setFieldsState] = useState(fieldsRef.current);
  const [invalid, setInvalid] = useState<'caption' | 'attributes' | null>(null);

  const setFields = (next: Fields) => {
    fieldsRef.current = next;
    setFieldsState(next);
  };

  const reset = (infoString: string | null) => {
    baseRef.current = infoString;
    setFields(codeBlockFields(infoString));
    setInvalid(null);
  };

  // Follows changes made elsewhere, such as by a collaborator, unless they
  // would overwrite what is being typed.
  const edited = !sameFields(fields, codeBlockFields(baseRef.current));
  useEffect(() => {
    if (info !== baseRef.current && !edited) {
      reset(info);
    }
  }, [info, edited]);

  const update = (changes: Partial<Fields>) => {
    setFields({ ...fieldsRef.current, ...changes });
    setInvalid(null);
  };

  const apply = ({ focus }: { focus: boolean }) => {
    const outcome = openCodeBlockForm(editor, {
      pos,
      infoString: baseRef.current,
    }).apply(fieldsRef.current);
    if (typeof outcome !== 'string') {
      setInvalid(outcome.invalid);
      return;
    }
    reset(editor.state.doc.nodeAt(pos)?.attrs.language ?? null);
    if (focus) {
      editor.commands.focus();
    }
  };

  const revert = () => {
    reset(baseRef.current);
    editor.commands.focus();
  };

  const sort = () => setFields(sortCodeBlockFields(fieldsRef.current));

  return (
    <div className="flex flex-col gap-1">
      <form
        ref={formRef}
        aria-label={m.code_block_fields_aria()}
        className="flex flex-wrap items-center gap-1"
        onSubmit={(event) => event.preventDefault()}
        onBlur={(event) => {
          if (!formRef.current?.contains(event.relatedTarget as Node | null)) {
            apply({ focus: false });
          }
        }}
        onKeyDown={(event) => {
          if (event.defaultPrevented || event.nativeEvent.isComposing) {
            return;
          }
          if (event.key === 'Enter') {
            event.preventDefault();
            apply({ focus: true });
          } else if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            revert();
          }
        }}
      >
        <LanguageField
          editor={editor}
          value={fields.language}
          onChange={(language) => update({ language })}
          onBlur={sort}
        />
        <FittingInput
          value={fields.caption}
          placeholder={m.code_block_fields_caption_placeholder()}
          aria-label={m.code_block_fields_caption_aria()}
          aria-invalid={invalid === 'caption'}
          autoComplete="off"
          onChange={(event) => update({ caption: event.target.value })}
        />
        <FittingInput
          value={fields.attributes}
          placeholder={m.code_block_fields_attributes_placeholder()}
          aria-label={m.code_block_fields_attributes_aria()}
          title={m.code_block_fields_attributes_hint()}
          aria-invalid={invalid === 'attributes'}
          autoComplete="off"
          spellCheck={false}
          className="font-mono"
          onChange={(event) => update({ attributes: event.target.value })}
          onBlur={sort}
        />
      </form>
      {invalid && (
        <p role="alert" className="px-1 text-xs text-destructive">
          {invalid === 'caption'
            ? m.code_block_fields_caption_invalid()
            : m.code_block_fields_attributes_invalid()}
        </p>
      )}
    </div>
  );
}

function LanguageField({
  editor,
  value,
  onChange,
  onBlur,
}: {
  editor: Editor;
  value: string;
  onChange: (value: string) => void;
  onBlur: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const listboxId = useId();
  const [languages, setLanguages] = useState<readonly string[]>([]);
  useEffect(() => {
    let mounted = true;
    highlightLanguages(editor.state).then(
      (loaded) => {
        if (mounted) {
          setLanguages(loaded);
        }
      },
      (error: unknown) => console.error(error),
    );
    return () => {
      mounted = false;
    };
  }, [editor]);
  const [caret, setCaret] = useState(() => languageRange(value).to);
  const [listMode, setListMode] = useState<ListMode>('closed');
  const [activeIndex, setActiveIndex] = useState(-1);
  const pendingCaretRef = useRef<number | null>(null);

  const suggestions =
    listMode === 'closed'
      ? []
      : suggestLanguages(languages, value, caret, {
          browse: listMode === 'browsing',
        });
  const expanded = suggestions.length > 0;

  const { refs, floatingStyles } = useFloating({
    open: expanded,
    placement: 'bottom-start',
    strategy: 'absolute',
    middleware: [
      offset(4),
      flip({ padding: 8 }),
      shift({ padding: 8 }),
      size({
        padding: 8,
        apply({ availableHeight, elements }) {
          // Overrides max-h-48, which still caps the list when flip() first
          // measures it.
          elements.floating.style.maxHeight = `min(12rem, ${Math.max(availableHeight, 0)}px)`;
        },
      }),
    ],
    whileElementsMounted: autoUpdate,
  });

  useLayoutEffect(() => {
    refs.setReference(inputRef.current);
  }, [refs]);

  useLayoutEffect(() => {
    const pending = pendingCaretRef.current;
    if (pending !== null) {
      pendingCaretRef.current = null;
      inputRef.current?.setSelectionRange(pending, pending);
      setCaret(pending);
    }
  });

  useEffect(() => {
    const listbox = refs.floating.current;
    const option = listbox?.querySelector<HTMLElement>(
      '[aria-selected="true"]',
    );
    if (activeIndex >= 0 && listbox && option) {
      scrollOptionIntoView(listbox, option);
    }
  }, [activeIndex, refs]);

  const updateCaret = () => {
    const next = inputRef.current?.selectionStart ?? 0;
    if (next !== caret) {
      setCaret(next);
      // The suggestions follow the caret, so the old highlight may now point
      // to another language or past the end of the list.
      setActiveIndex(-1);
    }
  };

  const closeList = () => {
    setListMode('closed');
    setActiveIndex(-1);
  };

  const pick = (language: string) => {
    const next = replaceLanguage(value, language);
    onChange(next.infoString);
    pendingCaretRef.current = next.caret;
    closeList();
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) {
      return;
    }
    const active = suggestions[activeIndex];
    switch (event.key) {
      case 'ArrowDown':
        if (expanded) {
          event.preventDefault();
          setActiveIndex((activeIndex + 1) % suggestions.length);
        } else if (
          suggestLanguages(languages, value, caret, { browse: true }).length
        ) {
          event.preventDefault();
          setListMode('browsing');
          setActiveIndex(0);
        }
        return;
      case 'ArrowUp':
        if (expanded) {
          event.preventDefault();
          setActiveIndex(
            (activeIndex <= 0 ? suggestions.length : activeIndex) - 1,
          );
        }
        return;
      case 'Enter':
      case 'Tab':
        if (active !== undefined) {
          event.preventDefault();
          pick(active);
        }
        return;
      case 'Escape':
        if (expanded) {
          event.preventDefault();
          event.stopPropagation();
          closeList();
        }
        return;
    }
  };

  return (
    <div>
      <FittingInput
        ref={inputRef}
        value={value}
        role="combobox"
        aria-label={m.code_block_fields_language_aria()}
        aria-autocomplete="list"
        aria-expanded={expanded}
        aria-controls={expanded ? listboxId : undefined}
        aria-activedescendant={
          expanded && activeIndex >= 0
            ? `${listboxId}-${activeIndex}`
            : undefined
        }
        placeholder={m.code_block_fields_language_placeholder()}
        autoComplete="off"
        spellCheck={false}
        className="font-mono"
        onChange={(event) => {
          onChange(event.target.value);
          setListMode('typing');
          setActiveIndex(-1);
          updateCaret();
        }}
        onSelect={updateCaret}
        onBlur={() => {
          closeList();
          onBlur();
        }}
        onKeyDown={handleKeyDown}
      />
      {expanded && (
        <div
          ref={refs.setFloating}
          style={floatingStyles}
          id={listboxId}
          role="listbox"
          aria-label={m.code_block_fields_suggestions_aria()}
          className="z-10 max-h-48 min-w-40 overflow-y-auto overscroll-none rounded-md border bg-popover p-1 text-popover-foreground shadow-md"
          // Keeps focus, and so the caret, in the field while picking.
          onMouseDown={(event) => event.preventDefault()}
        >
          {suggestions.map((language, index) => (
            // biome-ignore lint/a11y/useKeyWithClickEvents: the field keeps focus and drives the keyboard
            <div
              key={language}
              id={`${listboxId}-${index}`}
              role="option"
              aria-selected={index === activeIndex}
              tabIndex={-1}
              className={cn(
                'cursor-default rounded-sm px-2 py-1 font-mono text-sm',
                index === activeIndex && 'bg-accent text-accent-foreground',
              )}
              onMouseMove={() => setActiveIndex(index)}
              onClick={() => pick(language)}
            >
              {language}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
