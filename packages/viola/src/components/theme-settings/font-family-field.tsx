import { createContext, use, useCallback, useId, useMemo, useRef } from 'react';

import {
  TagInput,
  TagInputCombobox,
  type TagInputSection,
  TagInputTag,
  TagInputTags,
} from '@v/ui/custom/tag-input';
import { Plus } from '@v/ui/icon';
import { cn } from '@v/ui/lib/utils';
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

const getGroupLabel = (id: FontFamilyCandidateGroupId) =>
  ({
    project: m.theme_settings_font_family_group_project,
    theme: m.theme_settings_font_family_group_theme,
  })[id]();

type ComboboxOption =
  | { type: 'candidate'; candidate: FontFamilyCandidate }
  | { type: 'typed'; entries: FontFamilyEntry[] }
  | { type: 'fonts-pane'; emphasized: boolean };

function buildSections(
  { groups, openFontsPane }: FontFamilyPickerState,
  entries: readonly FontFamilyEntry[],
  query: string,
): TagInputSection<ComboboxOption>[] {
  const present = new Set(entries.map(fontFamilyEntryKey));
  const text = query.trim().replace(/\s+/g, ' ');
  const needle = text.toLowerCase();
  let exact = false;
  const sections: TagInputSection<ComboboxOption>[] = [];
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
      className={cn('truncate', view.kind !== 'project' && 'font-mono')}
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
          <span className="truncate font-mono">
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
  const picker = use(FontFamilyPickerContext);
  const { announce } = useAnnouncer();
  const inputRef = useRef<HTMLInputElement>(null);
  const kindIdPrefix = useId();
  const kindId = (kind: EntryKind) => `${kindIdPrefix}-${kind}`;
  const entries = useMemo(() => parseFontFamilyValue(value), [value]);

  const change = (next: FontFamilyEntry[], announcement: string) => {
    const text = serializeFontFamilyValue(next, value);
    if (text === value) {
      onRevert();
    } else {
      onCommit(text);
    }
    announce(announcement);
  };
  const add = (added: readonly FontFamilyEntry[]) => {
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
  const move = (from: number, to: number) => {
    const next = [...entries];
    next.splice(to, 0, ...next.splice(from, 1));
    change(
      next,
      m.theme_settings_font_family_moved({
        family: nameOf(entries[from]),
        position: to + 1,
        count: entries.length,
      }),
    );
  };
  const remove = (index: number) => {
    change(
      entries.filter((_, i) => i !== index),
      m.theme_settings_font_family_removed({ family: nameOf(entries[index]) }),
    );
  };

  const getSections = useCallback(
    (query: string) => buildSections(picker, entries, query),
    [picker, entries],
  );

  return (
    <TagInput invalid={invalid}>
      <TagInputTags
        aria-label={m.theme_settings_font_family_list_aria({ name: label })}
        count={entries.length}
        hint={m.theme_settings_font_family_chip_hint()}
        sortable
        onMove={move}
        onRemove={remove}
        onEmpty={() => inputRef.current?.focus()}
      >
        {entries.map((entry, index) => {
          const view = viewEntry(entry, picker.projectFonts);
          return (
            <TagInputTag
              key={index}
              index={index}
              removeLabel={m.theme_settings_font_family_remove_aria({
                family: nameOf(entry),
              })}
              aria-describedby={kindId(view.kind)}
              className={cn(
                view.kind !== 'project' &&
                  'border-dashed bg-background font-mono',
              )}
              style={view.style}
            >
              {view.label}
            </TagInputTag>
          );
        })}
      </TagInputTags>
      {(['project', 'family', 'value'] as const).map((kind) => (
        <span key={kind} id={kindId(kind)} className="sr-only">
          {getKindLabel(kind)}
        </span>
      ))}
      <TagInputCombobox
        ref={inputRef}
        aria-label={m.theme_settings_font_family_input_aria({ name: label })}
        aria-describedby={describedBy}
        aria-invalid={invalid || undefined}
        listboxLabel={m.theme_settings_font_family_listbox_aria({
          name: label,
        })}
        placeholder={
          entries.length === 0
            ? defaultValue
            : m.theme_settings_font_family_input_placeholder()
        }
        getSections={getSections}
        renderOption={(option) => (
          <OptionContent option={option} projectFonts={picker.projectFonts} />
        )}
        optionClassName={(option) =>
          option.type === 'fonts-pane'
            ? option.emphasized
              ? 'font-medium text-primary aria-selected:text-primary'
              : 'text-muted-foreground aria-selected:text-muted-foreground'
            : undefined
        }
        onSelect={(option, close) => {
          if (option.type === 'fonts-pane') {
            close();
            picker.openFontsPane?.();
          } else {
            add(
              option.type === 'candidate'
                ? [option.candidate.entry]
                : option.entries,
            );
          }
        }}
        onSubmitText={(text) => {
          const typed = readTypedEntries(text);
          add(typed);
          return typed.length > 0;
        }}
      />
    </TagInput>
  );
}
