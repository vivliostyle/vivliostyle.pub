'use client';

import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  rectSortingStrategy,
  SortableContext,
  useSortable,
} from '@dnd-kit/sortable';
import * as React from 'react';

import { X } from '../icon';
import { cn } from '../lib/utils';
import { Popover, PopoverAnchor, PopoverContent } from '../popover';

function TagInput({
  invalid,
  className,
  ...props
}: React.ComponentProps<'div'> & { invalid?: boolean }) {
  return (
    <div
      data-slot="tag-input"
      data-invalid={invalid || undefined}
      className={cn(
        'flex min-h-8 flex-wrap items-center gap-1 rounded-md border border-input bg-transparent px-1 py-0.5 shadow-xs focus-within:ring-1 focus-within:ring-ring data-invalid:border-destructive',
        className,
      )}
      {...props}
    />
  );
}

interface TagInputTagsContextValue {
  sortable: boolean;
  describedBy: string | undefined;
  tabbable: number;
  register: (index: number, element: HTMLButtonElement | null) => void;
  onFocus: (index: number) => void;
  onKeyDown: (index: number, event: React.KeyboardEvent) => void;
  onRemove: (index: number) => void;
}

const TagInputTagsContext =
  React.createContext<TagInputTagsContextValue | null>(null);

function useTagInputTags() {
  const context = React.use(TagInputTagsContext);
  if (!context) {
    throw new Error('TagInputTag must be used within TagInputTags');
  }
  return context;
}

const subscribeReducedMotion = (onChange: () => void) => {
  const query = matchMedia('(prefers-reduced-motion: reduce)');
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
};

const usePrefersReducedMotion = () =>
  React.useSyncExternalStore(
    subscribeReducedMotion,
    () => matchMedia('(prefers-reduced-motion: reduce)').matches,
    () => false,
  );

type TagInputTagsProps = Omit<
  React.ComponentProps<'ul'>,
  'children' | 'onKeyDown'
> & {
  /** Names the list, such as "Fonts of body text, in order of preference". */
  'aria-label': string;
  count: number;
  /** Tells how to move and remove tags; read after each tag's own description. */
  hint?: string;
  onRemove: (index: number) => void;
  /** Called once the last tag is removed, to take focus elsewhere. */
  onEmpty?: () => void;
  children: React.ReactNode;
} & (
    | { sortable: true; onMove: (from: number, to: number) => void }
    | { sortable?: false; onMove?: never }
  );

/**
 * The tags in order, one tab stop among them: arrow keys, Home and End move
 * between them, Delete or Backspace removes one, and when sortable, Alt with
 * an arrow key or dragging moves one.
 */
function TagInputTags({
  count,
  hint,
  sortable = false,
  onMove,
  onRemove,
  onEmpty,
  className,
  children,
  ...props
}: TagInputTagsProps) {
  const hintId = React.useId();
  const listRef = React.useRef<HTMLUListElement>(null);
  const buttons = React.useRef<(HTMLButtonElement | null)[]>([]);
  const [active, setActive] = React.useState(0);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 250, tolerance: 5 },
    }),
  );

  // Tags are keyed by position, so the button at a position stays the one
  // focused while the caller's list catches up with the change.
  const focusAt = (index: number) => {
    setActive(index);
    buttons.current[index]?.focus();
  };
  const remove = (index: number) => {
    onRemove(index);
    if (count === 1) {
      onEmpty?.();
    } else {
      focusAt(Math.min(index, count - 2));
    }
  };

  const handleKeyDown = (index: number, event: React.KeyboardEvent) => {
    const last = count - 1;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      const rtl =
        listRef.current &&
        getComputedStyle(listRef.current).direction === 'rtl';
      const forward = (event.key === 'ArrowRight') !== Boolean(rtl);
      const to = Math.max(0, Math.min(last, index + (forward ? 1 : -1)));
      if (event.altKey && !sortable) {
        return;
      }
      // Alt with an arrow key navigates the browser's history, even at an end
      if (to === index && !event.altKey) {
        return;
      }
      event.preventDefault();
      if (to === index) {
        return;
      }
      if (event.altKey) {
        onMove?.(index, to);
      }
      focusAt(to);
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      focusAt(event.key === 'Home' ? 0 : last);
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      remove(index);
    }
  };

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (over && active.id !== over.id) {
      onMove?.(Number(active.id), Number(over.id));
    }
  };

  const context: TagInputTagsContextValue = {
    sortable,
    describedBy: hint ? hintId : undefined,
    tabbable: Math.min(active, count - 1),
    register: (index, element) => {
      buttons.current[index] = element;
    },
    onFocus: setActive,
    onKeyDown: handleKeyDown,
    onRemove: remove,
  };

  if (count === 0) {
    return null;
  }
  const list = (
    <TagInputTagsContext.Provider value={context}>
      <ul
        ref={listRef}
        // biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role of a flex `ul`
        role="list"
        data-slot="tag-input-tags"
        className={cn('flex min-w-0 flex-wrap gap-1', className)}
        {...props}
      >
        {children}
      </ul>
      {hint && (
        <span id={hintId} className="sr-only">
          {hint}
        </span>
      )}
    </TagInputTagsContext.Provider>
  );
  if (!sortable) {
    return list;
  }
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={handleDragEnd}
    >
      <SortableContext
        items={Array.from({ length: count }, (_, i) => String(i))}
        strategy={rectSortingStrategy}
      >
        {list}
      </SortableContext>
    </DndContext>
  );
}

function SortableItem({
  index,
  className,
  style,
  ...props
}: React.ComponentProps<'li'> & { index: number }) {
  const sortable = useSortable({ id: String(index) });
  const reducedMotion = usePrefersReducedMotion();
  return (
    <li
      ref={sortable.setNodeRef}
      style={{
        ...style,
        transform: sortable.transform
          ? `translate3d(${sortable.transform.x}px, ${sortable.transform.y}px, 0)`
          : undefined,
        transition: reducedMotion ? undefined : sortable.transition,
      }}
      className={cn(
        'cursor-grab touch-manipulation select-none active:cursor-grabbing',
        sortable.isDragging && 'relative z-10 shadow-md',
        className,
      )}
      {...sortable.listeners}
      {...props}
    />
  );
}

function TagInputTag({
  index,
  removeLabel,
  'aria-describedby': describedBy,
  className,
  style,
  children,
}: {
  index: number;
  /** Names the remove button, such as "Remove Noto Serif JP". */
  removeLabel: string;
  'aria-describedby'?: string;
  className?: string;
  /** Applies to the tag's text, such as a font to show it in. */
  style?: React.CSSProperties;
  children: React.ReactNode;
}) {
  const tags = useTagInputTags();
  const itemProps = {
    'data-slot': 'tag-input-tag',
    className: cn(
      'flex max-w-full items-stretch rounded border bg-secondary text-secondary-foreground has-[[data-slot=tag-input-tag-label]:focus-visible]:ring-1 has-[[data-slot=tag-input-tag-label]:focus-visible]:ring-ring',
      className,
    ),
  };
  const content = (
    <>
      <button
        ref={(element) => tags.register(index, element)}
        type="button"
        data-slot="tag-input-tag-label"
        tabIndex={index === tags.tabbable ? 0 : -1}
        aria-describedby={
          [describedBy, tags.describedBy].filter(Boolean).join(' ') || undefined
        }
        className="min-h-6 min-w-0 cursor-[inherit] truncate rounded-l px-1.5 text-sm outline-none"
        style={style}
        onFocus={() => tags.onFocus(index)}
        onKeyDown={(event) => tags.onKeyDown(index, event)}
      >
        {children}
      </button>
      <button
        type="button"
        data-slot="tag-input-tag-remove"
        // Delete removes the focused tag, so the button needs no tab stop of its own
        tabIndex={-1}
        aria-label={removeLabel}
        title={removeLabel}
        className="grid min-h-6 w-6 shrink-0 cursor-pointer place-items-center rounded-r text-muted-foreground hover:bg-accent hover:text-accent-foreground [&_svg]:size-3"
        onClick={() => tags.onRemove(index)}
      >
        <X />
      </button>
    </>
  );
  return tags.sortable ? (
    <SortableItem index={index} {...itemProps}>
      {content}
    </SortableItem>
  ) : (
    <li {...itemProps}>{content}</li>
  );
}

export interface TagInputSection<Option> {
  key: string;
  /** Names the group of options; options without one go ungrouped. */
  heading?: string;
  options: readonly Option[];
}

const isComposing = (event: React.KeyboardEvent) =>
  event.nativeEvent.isComposing || event.keyCode === 229;

type TagInputComboboxProps<Option> = Omit<
  React.ComponentProps<'input'>,
  'value' | 'onChange' | 'onSelect' | 'role'
> & {
  'aria-label': string;
  listboxLabel: string;
  /** Called only while the list is open, as options are built only then. */
  getSections: (query: string) => readonly TagInputSection<Option>[];
  renderOption: (option: Option) => React.ReactNode;
  optionClassName?: (option: Option) => string | undefined;
  /** Called on picking an option; the query is cleared after it. */
  onSelect: (option: Option, close: () => void) => void;
  /**
   * Called on Enter while no option is shown, with what was typed; the query
   * is cleared after it unless it returns false.
   */
  onSubmitText?: (text: string) => boolean | undefined;
};

/**
 * The input that adds tags, as an editable combobox whose listbox of
 * suggestions it drives through `aria-activedescendant`, keeping focus in
 * the input.
 */
function TagInputCombobox<Option>({
  ref,
  listboxLabel,
  getSections,
  renderOption,
  optionClassName,
  onSelect,
  onSubmitText,
  className,
  onKeyDown,
  onBlur,
  onClick,
  ...props
}: TagInputComboboxProps<Option>) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  React.useImperativeHandle(ref, () => inputRef.current as HTMLInputElement);
  const listboxId = React.useId();
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const [active, setActive] = React.useState(0);
  const sections = React.useMemo(
    () => (open ? getSections(query) : []),
    [open, query, getSections],
  );
  const options = sections.flatMap((section) => section.options);
  const shown = open && options.length > 0;
  const activeIndex = Math.min(active, options.length - 1);
  const optionId = (index: number) => `${listboxId}-${index}`;

  React.useEffect(() => {
    if (shown) {
      document
        .getElementById(`${listboxId}-${activeIndex}`)
        ?.scrollIntoView({ block: 'nearest' });
    }
  }, [shown, activeIndex, listboxId]);

  const openAt = (index: number) => {
    setOpen(true);
    setActive(index);
  };
  const choose = (option: Option) => {
    onSelect(option, () => setOpen(false));
    setQuery('');
    setActive(0);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    onKeyDown?.(event);
    if (event.defaultPrevented || isComposing(event)) {
      return;
    }
    const count = options.length;
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        if (!open) {
          openAt(0);
        } else if (count > 0) {
          setActive((activeIndex + 1) % count);
        }
        break;
      case 'ArrowUp':
        event.preventDefault();
        if (!open) {
          openAt(Number.MAX_SAFE_INTEGER);
        } else if (count > 0) {
          setActive((activeIndex - 1 + count) % count);
        }
        break;
      case 'Enter': {
        event.preventDefault();
        if (shown) {
          choose(options[activeIndex]);
        } else if (
          query.trim() !== '' &&
          onSubmitText &&
          onSubmitText(query) !== false
        ) {
          setQuery('');
        }
        break;
      }
      case 'Escape':
        if (open) {
          event.preventDefault();
          setOpen(false);
        } else if (query) {
          event.preventDefault();
          setQuery('');
        }
        break;
      case 'Tab':
        setOpen(false);
        break;
    }
  };

  let index = 0;
  return (
    <Popover open={shown} onOpenChange={(next) => next || setOpen(false)}>
      <PopoverAnchor asChild>
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          data-slot="tag-input-combobox"
          aria-expanded={shown}
          aria-controls={shown ? listboxId : undefined}
          aria-activedescendant={shown ? optionId(activeIndex) : undefined}
          aria-autocomplete="list"
          className={cn(
            'h-6 min-w-24 flex-1 bg-transparent px-1 text-sm outline-none placeholder:text-muted-foreground',
            className,
          )}
          value={query}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          onChange={(event) => {
            setQuery(event.target.value);
            openAt(0);
          }}
          onClick={(event) => {
            onClick?.(event);
            if (open) {
              setOpen(false);
            } else {
              openAt(0);
            }
          }}
          onBlur={(event) => {
            onBlur?.(event);
            setOpen(false);
          }}
          onKeyDown={handleKeyDown}
          {...props}
        />
      </PopoverAnchor>
      <PopoverContent
        id={listboxId}
        role="listbox"
        aria-label={listboxLabel}
        data-slot="tag-input-listbox"
        align="start"
        className="max-h-72 w-(--radix-popover-trigger-width) min-w-72 overflow-y-auto p-1"
        onOpenAutoFocus={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => event.preventDefault()}
        // Keeps focus in the input, so that it stays the combobox's
        onMouseDown={(event) => event.preventDefault()}
        onInteractOutside={(event) => {
          if (event.target === inputRef.current) {
            event.preventDefault();
          }
        }}
      >
        {sections.map((section) => {
          const headingId = `${listboxId}-${section.key}`;
          return (
            // biome-ignore lint/a11y/useSemanticElements: an ARIA group of options; fieldset is for form controls
            <div
              key={section.key}
              role="group"
              aria-labelledby={section.heading ? headingId : undefined}
              className="not-first:mt-1 not-first:border-t not-first:pt-1"
            >
              {section.heading && (
                <div
                  id={headingId}
                  role="presentation"
                  className="px-2 py-1 text-xs font-medium text-muted-foreground"
                >
                  {section.heading}
                </div>
              )}
              {section.options.map((option) => {
                const i = index++;
                return (
                  // biome-ignore lint/a11y/useKeyWithClickEvents lint/a11y/useFocusableInteractive: focus stays in the input, which drives the keyboard through aria-activedescendant
                  <div
                    key={i}
                    id={optionId(i)}
                    role="option"
                    aria-selected={i === activeIndex}
                    data-slot="tag-input-option"
                    className={cn(
                      'flex cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-sm select-none aria-selected:bg-accent aria-selected:text-accent-foreground [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground',
                      optionClassName?.(option),
                    )}
                    onMouseMove={() => setActive(i)}
                    onClick={() => choose(option)}
                  >
                    {renderOption(option)}
                  </div>
                );
              })}
            </div>
          );
        })}
      </PopoverContent>
    </Popover>
  );
}

export { TagInput, TagInputCombobox, TagInputTag, TagInputTags };
