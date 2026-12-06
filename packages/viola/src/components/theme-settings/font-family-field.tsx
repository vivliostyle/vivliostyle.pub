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
  arrayMove,
  rectSortingStrategy,
  SortableContext,
  useSortable,
} from '@dnd-kit/sortable';
import {
  createContext,
  use,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';

import { Plus, X } from '@v/ui/icon';
import { cn } from '@v/ui/lib/utils';
import { Popover, PopoverAnchor, PopoverContent } from '@v/ui/popover';
import { m } from '../../generated/paraglide/messages';
import { serializeFontFamily } from '../../libs/fonts/font-css';
import type {
  FontFamilyCandidate,
  FontFamilyCandidateGroup,
  FontFamilyCandidateGroupId,
} from '../../libs/fonts/font-family-candidates';
import {
  type FontFamilyEntry,
  fontFamilyEntryKey,
  fontFamilyKey,
  parseFontFamilyValue,
  readTypedEntries,
  serializeFontFamilyEntry,
  serializeFontFamilyValue,
} from '../../libs/fonts/font-family-value';
import type { FieldProps } from './fields';
import { useAnnouncer } from './live-region';

export interface FontFamilyPicker {
  groups: readonly FontFamilyCandidateGroup[];
  /** Opens where fonts are added to the project; absent where there is no such place. */
  openFontsPane?: () => void;
}

type ProjectFonts = ReadonlyMap<string, FontFamilyCandidate>;

interface FontFamilyPickerState extends FontFamilyPicker {
  projectFonts: ProjectFonts;
}

const FontFamilyPickerContext = createContext<FontFamilyPickerState>({
  groups: [],
  projectFonts: new Map(),
});

// Rows are memoized, so candidates reach the fields here instead of through their props
export function FontFamilyPickerProvider({
  picker,
  children,
}: {
  picker: FontFamilyPicker | undefined;
  children: React.ReactNode;
}) {
  const groups = picker?.groups;
  const openFontsPane = picker?.openFontsPane;
  const state = useMemo<FontFamilyPickerState>(() => {
    const projectFonts = new Map(
      groups
        ?.find(({ id }) => id === 'project')
        ?.candidates.map((it) => [fontFamilyKey(it.entry.name), it]),
    );
    return { groups: groups ?? [], openFontsPane, projectFonts };
  }, [groups, openFontsPane]);
  return (
    <FontFamilyPickerContext.Provider value={state}>
      {children}
    </FontFamilyPickerContext.Provider>
  );
}

type EntryKind = 'project' | 'family' | 'value';

/** The project's fonts show as fonts; anything else as the CSS it is written as. */
interface EntryView {
  kind: EntryKind;
  label: string;
  style?: React.CSSProperties;
}

const nameOf = (entry: FontFamilyEntry) =>
  entry.kind === 'family' ? entry.name : entry.text;

function viewEntry(
  entry: FontFamilyEntry,
  projectFonts: ProjectFonts,
): EntryView {
  if (entry.kind === 'value') {
    return { kind: 'value', label: entry.text };
  }
  const candidate = projectFonts.get(fontFamilyKey(entry.name));
  if (!candidate) {
    return { kind: 'family', label: serializeFontFamily(entry.name) };
  }
  const family = serializeFontFamilyEntry({ kind: 'family', name: entry.name });
  return {
    kind: 'project',
    label: entry.name,
    // Characters the font lacks fall back to the app's font, not the browser's
    style: candidate.loaded
      ? { fontFamily: `${family}, var(--font-sans)` }
      : undefined,
  };
}

const getKindLabel = (kind: EntryKind) =>
  ({
    project: m.theme_settings_font_family_kind_project,
    family: m.theme_settings_font_family_kind_family,
    value: m.theme_settings_font_family_kind_value,
  })[kind]();

const isComposing = (event: React.KeyboardEvent) =>
  event.nativeEvent.isComposing || event.keyCode === 229;

const getGroupLabel = (id: FontFamilyCandidateGroupId) =>
  ({
    project: m.theme_settings_font_family_group_project,
    theme: m.theme_settings_font_family_group_theme,
  })[id]();

function FontFamilyChip({
  entry,
  view,
  index,
  describedBy,
  tabbable,
  buttonRef,
  onFocus,
  onKeyDown,
  onRemove,
}: {
  entry: FontFamilyEntry;
  view: EntryView;
  index: number;
  describedBy: string;
  tabbable: boolean;
  buttonRef: (element: HTMLButtonElement | null) => void;
  onFocus: () => void;
  onKeyDown: (event: React.KeyboardEvent) => void;
  onRemove: () => void;
}) {
  const sortable = useSortable({ id: String(index) });
  return (
    <li
      ref={sortable.setNodeRef}
      style={{
        transform: sortable.transform
          ? `translate3d(${sortable.transform.x}px, ${sortable.transform.y}px, 0)`
          : undefined,
        transition: sortable.transition,
      }}
      className={cn(
        'flex h-6 max-w-full touch-manipulation items-center rounded border',
        view.kind === 'project'
          ? 'bg-secondary text-secondary-foreground'
          : 'border-dashed bg-background font-mono',
        sortable.isDragging && 'relative z-10 shadow-md',
      )}
      {...sortable.listeners}
    >
      <button
        ref={buttonRef}
        type="button"
        tabIndex={tabbable ? 0 : -1}
        aria-describedby={describedBy}
        className={cn(
          'min-w-0 cursor-grab truncate rounded-l px-1.5 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
          view.kind === 'project' ? 'text-sm' : 'text-xs',
        )}
        style={view.style}
        onFocus={onFocus}
        onKeyDown={onKeyDown}
      >
        {view.label}
      </button>
      <button
        type="button"
        tabIndex={-1}
        aria-label={m.theme_settings_font_family_remove_aria({
          family: nameOf(entry),
        })}
        title={m.theme_settings_font_family_remove_aria({
          family: nameOf(entry),
        })}
        className="grid h-full w-5 shrink-0 cursor-pointer place-items-center rounded-r text-muted-foreground hover:bg-accent hover:text-accent-foreground [&_svg]:size-3"
        onClick={onRemove}
      >
        <X />
      </button>
    </li>
  );
}

function FontFamilyChips({
  entries,
  label,
  projectFonts,
  onChange,
  onLeave,
}: {
  entries: readonly FontFamilyEntry[];
  label: string;
  projectFonts: ProjectFonts;
  onChange: (entries: FontFamilyEntry[], announcement: string) => void;
  /** Called when the last chip is removed, to take focus elsewhere. */
  onLeave: () => void;
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  const kindId = (kind: EntryKind) => `${id}-${kind}`;
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const [active, setActive] = useState(0);
  const tabbable = Math.min(active, entries.length - 1);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 250, tolerance: 5 },
    }),
  );

  // Chips are keyed by position, so the button at a position stays the one
  // focused while the value catches up with the change.
  const focusAt = (index: number) => {
    setActive(index);
    buttons.current[index]?.focus();
  };
  const move = (from: number, to: number) => {
    onChange(
      arrayMove([...entries], from, to),
      m.theme_settings_font_family_moved({
        family: nameOf(entries[from]),
        position: to + 1,
        count: entries.length,
      }),
    );
  };
  const remove = (index: number) => {
    const next = entries.filter((_, i) => i !== index);
    onChange(
      next,
      m.theme_settings_font_family_removed({ family: nameOf(entries[index]) }),
    );
    if (next.length === 0) {
      onLeave();
    } else {
      focusAt(Math.min(index, next.length - 1));
    }
  };

  const handleKeyDown = (index: number) => (event: React.KeyboardEvent) => {
    const last = entries.length - 1;
    const step =
      event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
    if (step !== 0) {
      event.preventDefault();
      const to = Math.max(0, Math.min(last, index + step));
      if (event.altKey) {
        if (to !== index) {
          move(index, to);
        }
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
      move(Number(active.id), Number(over.id));
    }
  };

  if (entries.length === 0) {
    return null;
  }
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={handleDragEnd}
    >
      <SortableContext
        items={entries.map((_, i) => String(i))}
        strategy={rectSortingStrategy}
      >
        <ul
          aria-label={m.theme_settings_font_family_list_aria({ name: label })}
          className="flex min-w-0 flex-wrap gap-1"
        >
          {entries.map((entry, index) => {
            const view = viewEntry(entry, projectFonts);
            return (
              <FontFamilyChip
                key={index}
                entry={entry}
                view={view}
                index={index}
                describedBy={`${kindId(view.kind)} ${hintId}`}
                tabbable={index === tabbable}
                buttonRef={(element) => {
                  buttons.current[index] = element;
                }}
                onFocus={() => setActive(index)}
                onKeyDown={handleKeyDown(index)}
                onRemove={() => remove(index)}
              />
            );
          })}
        </ul>
      </SortableContext>
      <span id={hintId} className="sr-only">
        {m.theme_settings_font_family_chip_hint()}
      </span>
      {(['project', 'family', 'value'] as const).map((kind) => (
        <span key={kind} id={kindId(kind)} className="sr-only">
          {getKindLabel(kind)}
        </span>
      ))}
    </DndContext>
  );
}

type ComboboxOption =
  | { type: 'candidate'; candidate: FontFamilyCandidate }
  | { type: 'typed'; entries: FontFamilyEntry[] }
  | { type: 'fonts-pane'; emphasized: boolean };

interface ComboboxSection {
  key: string;
  heading?: string;
  options: ComboboxOption[];
}

function buildSections(
  { groups, openFontsPane }: FontFamilyPickerState,
  entries: readonly FontFamilyEntry[],
  query: string,
): ComboboxSection[] {
  const present = new Set(entries.map(fontFamilyEntryKey));
  const text = query.trim().replace(/\s+/g, ' ');
  const needle = text.toLowerCase();
  let exact = false;
  const sections: ComboboxSection[] = [];
  for (const { id, candidates } of groups) {
    const options: ComboboxOption[] = [];
    for (const candidate of candidates) {
      const name = candidate.entry.name.toLowerCase();
      exact ||= name === needle;
      if (
        name.includes(needle) &&
        !present.has(fontFamilyEntryKey(candidate.entry))
      ) {
        options.push({ type: 'candidate', candidate });
      }
    }
    if (
      id === 'project' &&
      candidates.length === 0 &&
      openFontsPane &&
      needle === ''
    ) {
      options.push({ type: 'fonts-pane', emphasized: true });
    }
    if (options.length > 0) {
      sections.push({ key: id, heading: getGroupLabel(id), options });
    }
  }
  const typed = readTypedEntries(text).filter(
    (entry) => !present.has(fontFamilyEntryKey(entry)),
  );
  if (!exact && typed.length > 0) {
    sections.push({
      key: 'typed',
      options: [{ type: 'typed', entries: typed }],
    });
  }
  const hasProjectFonts = groups.some(
    ({ id, candidates }) => id === 'project' && candidates.length > 0,
  );
  if (openFontsPane && hasProjectFonts) {
    sections.push({
      key: 'fonts-pane',
      options: [{ type: 'fonts-pane', emphasized: false }],
    });
  }
  return sections;
}

function EntryLabel({ view }: { view: EntryView }) {
  return (
    <span
      className={cn('truncate', view.kind !== 'project' && 'font-mono text-xs')}
      style={view.style}
    >
      {view.label}
    </span>
  );
}

function OptionContent({
  option,
  projectFonts,
}: {
  option: ComboboxOption;
  projectFonts: ProjectFonts;
}) {
  if (option.type === 'candidate') {
    return (
      <EntryLabel view={viewEntry(option.candidate.entry, projectFonts)} />
    );
  }
  if (option.type === 'typed') {
    const views = option.entries.map((entry) => viewEntry(entry, projectFonts));
    return (
      <>
        <Plus />
        {views.length === 1 ? (
          <>
            <span className="shrink-0 text-xs text-muted-foreground">
              {getKindLabel(views[0].kind)}
            </span>
            <EntryLabel view={views[0]} />
          </>
        ) : (
          <span className="truncate font-mono text-xs">
            {option.entries.map(serializeFontFamilyEntry).join(', ')}
          </span>
        )}
      </>
    );
  }
  return (
    <span>
      {option.emphasized
        ? m.theme_settings_font_family_add_project_fonts()
        : m.theme_settings_font_family_manage_project_fonts()}
    </span>
  );
}

function FontFamilyCombobox({
  inputRef,
  picker,
  entries,
  label,
  placeholder,
  describedBy,
  invalid,
  onAdd,
}: {
  inputRef: React.RefObject<HTMLInputElement | null>;
  picker: FontFamilyPickerState;
  entries: readonly FontFamilyEntry[];
  label: string;
  placeholder: string | undefined;
  describedBy: string | undefined;
  invalid: boolean;
  onAdd: (entries: FontFamilyEntry[]) => void;
}) {
  const listboxId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  // Fields of a long list are rarely opened, so their options are built only once one is
  const sections = useMemo(
    () => (open ? buildSections(picker, entries, query) : []),
    [open, picker, entries, query],
  );
  const options = sections.flatMap((section) => section.options);
  const shown = open && options.length > 0;
  const activeIndex = Math.min(active, options.length - 1);
  const optionId = (index: number) => `${listboxId}-${index}`;

  useEffect(() => {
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
  const choose = (option: ComboboxOption) => {
    if (option.type === 'fonts-pane') {
      setOpen(false);
      picker.openFontsPane?.();
      return;
    }
    onAdd(
      option.type === 'candidate' ? [option.candidate.entry] : option.entries,
    );
    setQuery('');
    setActive(0);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (isComposing(event)) {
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
        const option = shown ? options[activeIndex] : undefined;
        if (option) {
          choose(option);
        } else {
          const typed = readTypedEntries(query);
          if (typed.length > 0) {
            onAdd(typed);
            setQuery('');
          }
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
          aria-expanded={shown}
          aria-controls={shown ? listboxId : undefined}
          aria-activedescendant={shown ? optionId(activeIndex) : undefined}
          aria-autocomplete="list"
          aria-label={m.theme_settings_font_family_input_aria({ name: label })}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          className="h-6 min-w-24 flex-1 bg-transparent px-1 text-sm outline-none placeholder:text-muted-foreground"
          placeholder={placeholder}
          value={query}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          onChange={(event) => {
            setQuery(event.target.value);
            openAt(0);
          }}
          onClick={() => (open ? setOpen(false) : openAt(0))}
          onBlur={() => setOpen(false)}
          onKeyDown={handleKeyDown}
        />
      </PopoverAnchor>
      <PopoverContent
        id={listboxId}
        role="listbox"
        aria-label={m.theme_settings_font_family_listbox_aria({ name: label })}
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
                    className={cn(
                      'flex cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-sm select-none [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground',
                      i === activeIndex && 'bg-accent text-accent-foreground',
                      option.type === 'fonts-pane' &&
                        (option.emphasized
                          ? 'font-medium text-primary'
                          : 'text-muted-foreground'),
                    )}
                    onMouseMove={() => setActive(i)}
                    onClick={() => choose(option)}
                  >
                    <OptionContent
                      option={option}
                      projectFonts={picker.projectFonts}
                    />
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

/** Edits a `font-family` value as the list of names and CSS it falls back through. */
export function FontFamilyField({
  value,
  defaultValue,
  label,
  describedBy,
  invalid,
  onCommit,
  onRevert,
}: FieldProps) {
  const entries = useMemo(() => parseFontFamilyValue(value), [value]);
  const picker = use(FontFamilyPickerContext);
  const { announce } = useAnnouncer();
  const inputRef = useRef<HTMLInputElement>(null);
  const change = (next: FontFamilyEntry[], announcement: string) => {
    const text = serializeFontFamilyValue(next, value);
    if (text === value) {
      onRevert();
    } else {
      onCommit(text);
    }
    announce(announcement);
  };
  const add = (added: FontFamilyEntry[]) => {
    const present = new Set(entries.map(fontFamilyEntryKey));
    const fresh = added.filter(
      (entry) => !present.has(fontFamilyEntryKey(entry)),
    );
    if (fresh.length > 0) {
      change(
        [...entries, ...fresh],
        m.theme_settings_font_family_added({
          family: fresh.map(nameOf).join(', '),
        }),
      );
    }
  };

  return (
    <div
      className={cn(
        'flex min-h-8 flex-wrap items-center gap-1 rounded-md border border-input bg-transparent px-1 py-0.5 shadow-xs focus-within:ring-1 focus-within:ring-ring',
        invalid && 'border-destructive',
      )}
    >
      <FontFamilyChips
        entries={entries}
        label={label}
        projectFonts={picker.projectFonts}
        onChange={change}
        onLeave={() => inputRef.current?.focus()}
      />
      <FontFamilyCombobox
        inputRef={inputRef}
        picker={picker}
        entries={entries}
        label={label}
        placeholder={
          entries.length === 0
            ? defaultValue
            : m.theme_settings_font_family_input_placeholder()
        }
        describedBy={describedBy}
        invalid={invalid}
        onAdd={add}
      />
    </div>
  );
}
