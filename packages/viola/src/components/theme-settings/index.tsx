import {
  lazy,
  use,
  useCallback,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useOptimistic,
  useRef,
  useState,
  useTransition,
} from 'react';

import { Button } from '@v/ui/button';
import { LoadingUI } from '@v/ui/custom/loading-ui';
import { Code, SlidersHorizontal, TriangleAlert } from '@v/ui/icon';
import { m } from '../../generated/paraglide/messages';
import { PrerenderedViews, usePrerender } from '../../hooks/use-prerender';
import {
  loadThemeVariableSchema,
  parseThemeCss,
  resolvePageDefaults,
  resolveThemeDefaults,
  scanThemeDeclarations,
  THEME_SCOPES,
  type ThemeCssModel,
  type ThemeDeclarations,
  type ThemeScopeId,
  type ThemeVariableSchema,
} from '../../libs/theme-variables';
import { commitValue } from './commit';
import {
  type FontFamilyPicker,
  FontFamilyPickerProvider,
} from './font-family-field';
import { AnnouncerProvider } from './live-region';
import { getWritingMode } from './margin-box-content';
import { getCategoryLabel, getGroupLabel, qualifyLabel } from './messages';
import {
  buildSettingsRows,
  findSection,
  indexSettings,
  isFiltering,
  matchSettings,
  type SettingsRow,
  type SettingsTocGroup,
} from './rows';
import type { CommitHandler } from './setting-row';
import { SettingsList } from './settings-list';
import { SettingsSectionSelect, SettingsToc } from './settings-toc';
import { SettingsSearchField, SettingsToolbar } from './settings-toolbar';
import {
  defaultThemeCssEditorView,
  type ThemeCssEditorMode,
  type ThemeCssEditorView,
} from './view';

const CodeEditor = lazy(() => import('../code-editor'));

const PAGE_SIZE = 150;

export interface ThemeCssEditorProps {
  css: string;
  /** Bundled CSS of the installed theme package, which sets the defaults. */
  themeCss?: string;
  /** Language of the document, for defaults declared under `:lang()`. */
  language?: string;
  onCssChange: (css: string) => void;
  /** The view to open with; later changes do not reach the editor. */
  initialView?: ThemeCssEditorView;
  onViewChange?: (view: ThemeCssEditorView) => void;
  fontFamilyPicker?: FontFamilyPicker;
}

type SchemaResult =
  | { ok: true; schema: ThemeVariableSchema }
  | { ok: false; schema?: undefined };

// Kept outside the editor: a mount that suspends throws its state away, and
// each retry of it would otherwise request a schema that failed once more.
let schemaRequest: Promise<SchemaResult> | undefined;
function requestSchema(retry = false): Promise<SchemaResult> {
  if (!schemaRequest || retry) {
    schemaRequest = loadThemeVariableSchema().then(
      (schema) => ({ ok: true, schema }),
      () => ({ ok: false }),
    );
  }
  return schemaRequest;
}

/** State that only holds for one filter; it resets when the filter changes. */
function useFilterScopedState<T>(
  filterKey: string,
  initial: () => T,
  first: () => T = initial,
) {
  const [state, setState] = useState(() => ({
    key: filterKey,
    value: first(),
  }));
  if (state.key !== filterKey) {
    setState({ key: filterKey, value: initial() });
  }
  const set = useCallback(
    (update: (value: T) => T) =>
      setState((prev) => ({
        key: filterKey,
        value: update(prev.key === filterKey ? prev.value : initial()),
      })),
    [filterKey, initial],
  );
  return [state.value, set] as const;
}

/** Rows shown per section, raised by "show more". */
type Limits = Readonly<Record<string, number>>;

const noLimits = (): Limits => ({});
// Views are keyed by strings, and `null` stands for every match.
const toListKey = (section: string | null) => section ?? '';
const fromListKey = (key: string) => (key === '' ? null : key);
const noSection = () => null;
const noDefaults = () => undefined;

function resolveSection(
  toc: readonly SettingsTocGroup[],
  requested: string | null,
  filtering: boolean,
): string | null {
  if (requested !== null && findSection(toc, requested)) {
    return requested;
  }
  // Only a filter narrows the list enough to show every section at once.
  return filtering ? null : (toc[0]?.key ?? null);
}

function useThemeSettings(
  schema: ThemeVariableSchema | undefined,
  model: ThemeCssModel | null,
  theme: ThemeDeclarations | undefined,
  language: string | undefined,
  initialView: ThemeCssEditorView,
) {
  const [query, setQuery] = useState(initialView.query);
  const [modifiedOnly, setModifiedOnly] = useState(initialView.modifiedOnly);
  const [showAdvanced, setShowAdvanced] = useState(initialView.showAdvanced);
  const [scope, setScope] = useState<ThemeScopeId>(initialView.scope);
  // Each margin box lists its settings apart, each with a picker of its own.
  const [marginBoxSpread, setMarginBoxSpread] = useState(false);

  const filter = useMemo(
    () => ({ query, modifiedOnly }),
    [query, modifiedOnly],
  );
  const filtering = isFiltering(filter);
  const filterKey = JSON.stringify([query, modifiedOnly, scope]);
  // The section picked while filtering is tracked apart, so that clearing the
  // filter returns to the section being browsed before.
  const [browseSection, setBrowseSection] = useState<string | null>(() =>
    filtering ? null : initialView.section,
  );
  const [filterSection, setFilterSection] = useFilterScopedState<string | null>(
    filterKey,
    noSection,
    () => (filtering ? initialView.section : null),
  );
  const requestedSection = filtering ? filterSection : browseSection;

  const index = useMemo(
    () =>
      schema
        ? indexSettings({
            groups: schema.groups,
            getGroupLabel,
            getCategoryLabel,
            qualifyLabel,
          })
        : null,
    [schema],
  );
  const matches = useMemo(() => {
    if (!index || !model) {
      return null;
    }
    const variables = model.scopes[scope].variables;
    return matchSettings({
      index,
      scope,
      filter,
      isModified: (name) => Object.hasOwn(variables, name),
      showAdvanced,
    });
  }, [index, model, scope, filter, showAdvanced]);
  const toc = matches?.toc ?? [];
  const section = resolveSection(toc, requestedSection, filtering);
  // The list of a section takes a while to mount, so it renders in a
  // transition while the table of contents shows the pick right away.
  const [, startTransition] = useTransition();
  const [pickedSection, setPickedSection] = useOptimistic(section);
  // A query re-renders the whole list, which the next keystroke interrupts.
  const handleQueryChange = useCallback(
    (next: string) => startTransition(() => setQuery(next)),
    [],
  );

  const listKey = toListKey(section);
  const prerender = usePrerender(listKey, { resetKey: filterKey });
  const [limits, setLimits] = useFilterScopedState(filterKey, noLimits);
  // Rebuilt per section only when its matches or limit change, so that the
  // hidden lists keep their rows and skip re-rendering.
  const rowsCache = useMemo(() => new Map<string, SettingsRow[]>(), [matches]);
  const getRows = (key: string) => {
    if (!matches) {
      return [];
    }
    const limit = limits[key] ?? PAGE_SIZE;
    const cacheKey = `${key}\n${limit}`;
    let rows = rowsCache.get(cacheKey);
    if (!rows) {
      rows = buildSettingsRows(matches, fromListKey(key), limit);
      rowsCache.set(cacheKey, rows);
    }
    return rows;
  };
  const rows = getRows(listKey);

  const scopeCounts = useMemo(
    () =>
      Object.fromEntries(
        THEME_SCOPES.map(({ id }) => [
          id,
          Object.keys(model?.scopes[id].variables ?? {}).filter(
            (name) => !schema || schema.byName.has(name),
          ).length,
        ]),
      ) as Record<ThemeScopeId, number>,
    [model, schema],
  );

  const getDefaultValue = useMemo(
    () =>
      schema
        ? resolveThemeDefaults({ schema, theme, language, scope })
        : noDefaults,
    [schema, theme, language, scope],
  );
  const getPageDefault = useMemo(() => {
    if (!schema) {
      return noDefaults;
    }
    const resolvers = new Map<string, (name: string) => string | undefined>();
    return (pageClasses: readonly string[], name: string) => {
      const key = pageClasses.join(' ');
      let resolve = resolvers.get(key);
      if (!resolve) {
        resolve = resolvePageDefaults({ schema, theme, language, pageClasses });
        resolvers.set(key, resolve);
      }
      return resolve(name);
    };
  }, [schema, theme, language]);
  const writingMode = useMemo(
    () =>
      model && schema
        ? getWritingMode(
            model,
            resolveThemeDefaults({
              schema,
              theme,
              language,
              scope: 'print-root',
            }),
          )
        : 'horizontal-tb',
    [model, schema, theme, language],
  );

  const handleSelect = useCallback(
    (next: string | null) =>
      startTransition(() => {
        setPickedSection(next);
        if (filtering) {
          setFilterSection(() => next);
        } else {
          setBrowseSection(next);
        }
      }),
    [filtering, setFilterSection, setPickedSection],
  );

  const handleShowMore = useCallback(
    () =>
      startTransition(() =>
        setLimits((prev) => ({
          ...prev,
          [listKey]: (prev[listKey] ?? PAGE_SIZE) + PAGE_SIZE,
        })),
      ),
    [listKey, setLimits],
  );

  const { triggerProps } = prerender;
  const getPrerenderProps = useCallback(
    (next: string | null) => triggerProps(toListKey(next)),
    [triggerProps],
  );

  const matchCount = matches?.matchCount ?? 0;
  return {
    view: {
      query,
      scope,
      modifiedOnly,
      showAdvanced,
      section: requestedSection,
    },
    search: { query, onQueryChange: handleQueryChange },
    toolbar: {
      scope,
      onScopeChange: setScope,
      scopeCounts,
      modifiedOnly,
      onModifiedOnlyChange: setModifiedOnly,
      showAdvanced,
      onShowAdvancedChange: setShowAdvanced,
      matchCount: filtering ? matchCount : null,
    },
    listSection: section,
    toc: {
      toc,
      section: pickedSection,
      filtering,
      matchCount,
      onSelect: handleSelect,
      getPrerenderProps,
    },
    lists: { current: listKey, keys: prerender.keys, getRows },
    list: {
      rows,
      scope,
      getDefaultValue,
      getPageDefault,
      writingMode,
      marginBoxSpread,
      onMarginBoxSpreadChange: setMarginBoxSpread,
      onShowMore: handleShowMore,
      onSwitchScope: setScope,
    },
  };
}

/**
 * Edits one stylesheet either through the theme variables or as CSS text. The
 * text is the only state: the settings are parsed from it and every change
 * is a minimal patch of it, so both views always agree.
 */
export default function ThemeCssEditor({
  css,
  themeCss,
  language,
  onCssChange,
  initialView = defaultThemeCssEditorView,
  onViewChange,
  fontFamilyPicker,
}: ThemeCssEditorProps) {
  const [mode, setMode] = useState<ThemeCssEditorMode>(initialView.mode);
  // Opening the CSS editor loads it, and retrying loads the schema: both keep
  // the current view until then.
  const [isPending, startTransition] = useTransition();
  const switchMode = (next: ThemeCssEditorMode) =>
    startTransition(() => setMode(next));
  const cssRef = useRef(css);
  const onCssChangeRef = useRef(onCssChange);
  useLayoutEffect(() => {
    cssRef.current = css;
    onCssChangeRef.current = onCssChange;
  });

  // Stable, so that CodeEditor does not rebuild its view on every render, and
  // reading the ref keeps back-to-back commits from patching stale text.
  const emit = useCallback((next: string) => {
    if (next !== cssRef.current) {
      cssRef.current = next;
      onCssChangeRef.current(next);
    }
  }, []);

  const handleCommit = useCallback<CommitHandler>(
    (scope, name, descriptor, value) => {
      const result = commitValue(cssRef.current, {
        scope,
        name,
        descriptor,
        value,
      });
      if (!result.ok) {
        return result.error;
      }
      emit(result.css);
      return null;
    },
    [emit],
  );

  const [schemaPromise, setSchemaPromise] = useState(requestSchema);
  const { schema } = use(schemaPromise);
  // Not parsed while the CSS editor is open, as it would run per keystroke.
  const model = useMemo(
    () => (mode === 'settings' ? parseThemeCss(css) : null),
    [css, mode],
  );
  // A bundle runs to hundreds of KB, so a theme installed while the editor is
  // open is scanned in a deferred render. The first render scans it at once,
  // so that the defaults do not change under the user right after it shows.
  const deferredThemeCss = useDeferredValue(themeCss ?? null);
  const theme = useMemo(
    () =>
      deferredThemeCss === null
        ? undefined
        : scanThemeDeclarations(deferredThemeCss),
    [deferredThemeCss],
  );
  const settings = useThemeSettings(
    schema,
    model,
    theme,
    language,
    initialView,
  );

  const { query, scope, modifiedOnly, showAdvanced, section } = settings.view;
  const onViewChangeRef = useRef(onViewChange);
  useLayoutEffect(() => {
    onViewChangeRef.current = onViewChange;
  });
  useEffect(() => {
    onViewChangeRef.current?.({
      mode,
      query,
      scope,
      modifiedOnly,
      showAdvanced,
      section,
    });
  }, [mode, query, scope, modifiedOnly, showAdvanced, section]);

  const rootRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = rootRef.current;
    const header = headerRef.current;
    if (!root || !header) {
      return;
    }
    const observer = new ResizeObserver(() => {
      root.style.setProperty(
        '--settings-header-height',
        `${header.offsetHeight}px`,
      );
    });
    observer.observe(header);
    return () => observer.disconnect();
  }, []);

  // The pane keeps its scroll position, which would open the new section
  // midway once the list top has scrolled under the header.
  const revealList = useCallback(() => {
    const list = listRef.current;
    const header = headerRef.current;
    if (
      list &&
      header &&
      list.getBoundingClientRect().top < header.getBoundingClientRect().bottom
    ) {
      list.scrollIntoView({ block: 'start' });
    }
  }, []);
  const revealPendingRef = useRef(false);
  const listSectionRef = useRef(settings.listSection);
  const onSelectRef = useRef(settings.toc.onSelect);
  useLayoutEffect(() => {
    listSectionRef.current = settings.listSection;
    onSelectRef.current = settings.toc.onSelect;
  });
  // Stable, so that a pick does not re-render the whole table of contents.
  const handleSelect = useCallback(
    (section: string | null) => {
      if (section === listSectionRef.current) {
        revealList();
        return;
      }
      revealPendingRef.current = true;
      onSelectRef.current(section);
    },
    [revealList],
  );
  const { rows } = settings.list;
  // Waits for the rows of the picked section, which come in a transition.
  useLayoutEffect(() => {
    if (revealPendingRef.current) {
      revealPendingRef.current = false;
      revealList();
    }
  }, [rows, revealList]);
  const toc = { ...settings.toc, onSelect: handleSelect };
  const showToolbar = mode === 'settings' && schema !== undefined;
  const isCss = mode === 'css';

  return (
    <AnnouncerProvider>
      <FontFamilyPickerProvider picker={fontFamilyPicker}>
        <div ref={rootRef} className="@container">
          <div
            ref={headerRef}
            className="sticky top-0 z-10 grid gap-2 bg-background py-2"
          >
            <div className="flex items-center gap-2">
              {showToolbar && (
                <SettingsSearchField {...settings.search} className="flex-1" />
              )}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="ml-auto"
                loading={isPending}
                onClick={() => switchMode(isCss ? 'settings' : 'css')}
              >
                {isCss ? (
                  <SlidersHorizontal aria-hidden />
                ) : (
                  <Code aria-hidden />
                )}
                <span>
                  {isCss
                    ? m.theme_settings_mode_gui()
                    : m.theme_settings_mode_css()}
                </span>
                <LoadingUI>{m.theme_settings_loading()}</LoadingUI>
              </Button>
            </div>
            {showToolbar && (
              <>
                <SettingsToolbar {...settings.toolbar} />
                {model && (
                  <SettingsSectionSelect {...toc} className="@md:hidden" />
                )}
              </>
            )}
          </div>
          {/* Outside the views, so that switching to the settings changes the
            text of a mounted region, which is what gets announced. */}
          <div role="status">
            {model && model.diagnostics.length > 0 && (
              <div className="mb-2 flex items-start gap-2 rounded-md border border-destructive/50 p-3 text-sm">
                <TriangleAlert
                  aria-hidden
                  className="mt-0.5 size-4 shrink-0 text-destructive"
                />
                <div className="grid flex-1 justify-items-start gap-2">
                  <p>{m.theme_settings_css_broken()}</p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    loading={isPending}
                    onClick={() => switchMode('css')}
                  >
                    <span>{m.theme_settings_open_css_editor()}</span>
                    <LoadingUI>{m.theme_settings_loading()}</LoadingUI>
                  </Button>
                </div>
              </div>
            )}
          </div>
          {isCss ? (
            <CodeEditor
              aria-label={m.theme_custom_css_editor_aria()}
              code={css}
              onCodeUpdate={emit}
            />
          ) : schema && model ? (
            <div className="grid items-start gap-x-4 @md:grid-cols-[10rem_minmax(0,1fr)] @3xl:grid-cols-[14rem_minmax(0,1fr)]">
              <SettingsToc
                {...toc}
                className="sticky top-(--settings-header-height) hidden max-h-[calc(100svh-var(--settings-header-height))] overflow-y-auto overscroll-contain scrollbar-stable py-2 @md:block"
              />
              <div
                ref={listRef}
                className="min-w-0 scroll-mt-(--settings-header-height) py-2"
              >
                <PrerenderedViews
                  current={settings.lists.current}
                  keys={settings.lists.keys}
                >
                  {(key) => (
                    <SettingsList
                      {...settings.list}
                      rows={settings.lists.getRows(key)}
                      model={model}
                      onCommit={handleCommit}
                      onSelectSection={handleSelect}
                    />
                  )}
                </PrerenderedViews>
              </div>
            </div>
          ) : (
            <div className="grid justify-items-start gap-2 py-4 text-sm">
              <p role="alert">{m.theme_settings_load_error()}</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                loading={isPending}
                onClick={() =>
                  startTransition(() => setSchemaPromise(requestSchema(true)))
                }
              >
                <span>{m.theme_settings_retry()}</span>
                <LoadingUI>{m.theme_settings_loading()}</LoadingUI>
              </Button>
            </div>
          )}
        </div>
      </FontFamilyPickerProvider>
    </AnnouncerProvider>
  );
}
