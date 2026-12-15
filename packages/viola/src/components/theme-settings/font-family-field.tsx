import { createContext, use, useCallback, useId, useMemo, useRef } from 'react';

import {
  TagInput,
  TagInputCombobox,
  type TagInputSection,
  TagInputTag,
  TagInputTags,
} from '@v/ui/custom/tag-input';
import { HardDrive, Plus } from '@v/ui/icon';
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

interface DefinedFonts {
  project: ReadonlyMap<string, FontFamilyCandidate>;
  theme: ReadonlyMap<string, FontFamilyCandidate>;
}

interface FontFamilyPickerState extends FontFamilyPicker {
  /** Absent where nothing tells which families the project and the theme define. */
  definedFonts?: DefinedFonts;
}

const FontFamilyPickerContext = createContext<FontFamilyPickerState>({
  groups: [],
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
    const candidatesOf = (groupId: FontFamilyCandidateGroupId) =>
      new Map(
        groups
          ?.find(({ id }) => id === groupId)
          ?.candidates.map((it) => [fontFamilyKey(it.entry.name), it]),
      );
    const definedFonts = groups && {
      project: candidatesOf('project'),
      theme: candidatesOf('theme'),
    };
    return { groups: groups ?? [], openFontsPane, definedFonts };
  }, [groups, openFontsPane]);
  return (
    <FontFamilyPickerContext.Provider value={state}>
      {children}
    </FontFamilyPickerContext.Provider>
  );
}

type EntryKind = 'project' | 'installed' | 'family' | 'value';

/**
 * The project's fonts and installed ones show as fonts; anything else as the
 * CSS it is written as.
 */
interface EntryView {
  kind: EntryKind;
  label: string;
  style?: React.CSSProperties;
  installed?: boolean;
}

const nameOf = (entry: FontFamilyEntry) =>
  entry.kind === 'family' ? entry.name : entry.text;

function viewEntry(
  entry: FontFamilyEntry,
  definedFonts: DefinedFonts | undefined,
): EntryView {
  if (entry.kind === 'value') {
    return { kind: 'value', label: entry.text };
  }
  const key = fontFamilyKey(entry.name);
  const candidate = definedFonts?.project.get(key);
  const themeCandidate = definedFonts?.theme.get(key);
  if (!definedFonts || (!candidate && themeCandidate)) {
    return {
      kind: 'family',
      label: serializeFontFamily(entry.name),
      installed: themeCandidate?.installed,
    };
  }
  const family = serializeFontFamilyEntry({ kind: 'family', name: entry.name });
  // Characters the font lacks fall back to the app's font, not the browser's
  const style = { fontFamily: `${family}, var(--font-sans)` };
  if (!candidate) {
    return { kind: 'installed', label: entry.name, installed: true, style };
  }
  return {
    kind: 'project',
    label: entry.name,
    installed: candidate.installed,
    style: candidate.loaded ? style : undefined,
  };
}

const getKindLabel = (kind: EntryKind) =>
  ({
    project: m.theme_settings_font_family_kind_project,
    installed: m.theme_settings_font_family_kind_installed,
    family: m.theme_settings_font_family_kind_family,
    value: m.theme_settings_font_family_kind_value,
  })[kind]();

const getGroupLabel = (id: FontFamilyCandidateGroupId) =>
  ({
    project: m.theme_settings_font_family_group_project,
    theme: m.theme_settings_font_family_group_theme,
    installed: m.theme_settings_font_family_group_installed,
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

function InstalledMark() {
  const description = m.theme_settings_font_family_installed();
  return (
    <span className="inline-flex shrink-0 align-middle" title={description}>
      <HardDrive className="size-3 text-muted-foreground" aria-hidden />
      <span className="sr-only">{description}</span>
    </span>
  );
}

const showsAsFont = (kind: EntryKind) =>
  kind === 'project' || kind === 'installed';

function EntryLabel({ view }: { view: EntryView }) {
  return (
    <>
      <span
        className={cn('truncate', !showsAsFont(view.kind) && 'font-mono')}
        style={view.style}
      >
        {view.label}
      </span>
      {view.installed && <InstalledMark />}
    </>
  );
}

function OptionContent({
  option,
  definedFonts,
}: {
  option: ComboboxOption;
  definedFonts: DefinedFonts | undefined;
}) {
  if (option.type === 'candidate') {
    return (
      <EntryLabel view={viewEntry(option.candidate.entry, definedFonts)} />
    );
  }
  if (option.type === 'typed') {
    const views = option.entries.map((entry) => viewEntry(entry, definedFonts));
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
  const installedId = `${kindIdPrefix}-installed`;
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
          const view = viewEntry(entry, picker.definedFonts);
          return (
            <TagInputTag
              key={index}
              index={index}
              removeLabel={m.theme_settings_font_family_remove_aria({
                family: nameOf(entry),
              })}
              aria-describedby={
                // The description of an installed font starts by saying it is one
                view.kind === 'installed'
                  ? installedId
                  : view.installed
                    ? `${kindId(view.kind)} ${installedId}`
                    : kindId(view.kind)
              }
              className={cn(
                !showsAsFont(view.kind) &&
                  'border-dashed bg-background font-mono',
              )}
              style={view.style}
            >
              {view.label}
              {view.installed && (
                <HardDrive
                  className="ms-1 inline size-3 align-middle text-muted-foreground"
                  aria-hidden
                />
              )}
            </TagInputTag>
          );
        })}
      </TagInputTags>
      {(['project', 'family', 'value'] as const).map((kind) => (
        <span key={kind} id={kindId(kind)} className="sr-only">
          {getKindLabel(kind)}
        </span>
      ))}
      <span id={installedId} className="sr-only">
        {m.theme_settings_font_family_installed()}
      </span>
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
          <OptionContent option={option} definedFonts={picker.definedFonts} />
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
