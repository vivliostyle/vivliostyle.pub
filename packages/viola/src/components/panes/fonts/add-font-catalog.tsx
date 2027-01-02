import {
  use,
  useDeferredValue,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useSnapshot } from 'valtio';

import { Button } from '@v/ui/button';
import { Search } from '@v/ui/icon';
import { Input } from '@v/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@v/ui/select';
import { m } from '../../../generated/paraglide/messages';
import { getLocale } from '../../../generated/paraglide/runtime';
import { useVirtualRows } from '../../../hooks/use-virtual-rows';
import type { FontCatalogFamily } from '../../../libs/fonts/catalog';
import {
  catalogCategories,
  catalogLanguageOptions,
  searchFontCatalog,
  subsetOfLanguage,
} from '../../../libs/fonts/catalog-search';
import {
  isVariableFamily,
  previewFaceOf,
  sampleCss2Family,
  staticFacesOf,
} from '../../../libs/fonts/catalog-selection';
import { fontFamilyKey } from '../../../libs/fonts/font-family-value';
import type { FontProvider } from '../../../libs/fonts/provider';
import { $project } from '../../../stores/accessors';
import type { FontProviderId } from '../../../stores/font-providers';
import { CatalogFamilyDetail } from './add-font-catalog-family';
import type { AddFontTab, AddFontTabProps } from './add-font-tabs';
import {
  createSampleFonts,
  forgetProviderCatalog,
  loadProviderCatalog,
  type SampleFonts,
  useSampleFont,
} from './catalog-samples';
import { categoryLabel } from './labels';
import { useProjectFonts } from './use-project-fonts';

const ROW_HEIGHT = 64;
const ALL = 'all';

/** A tab to add the families of the provider's catalog from. */
export function createCatalogTab(
  provider: FontProvider<FontProviderId>,
): AddFontTab {
  return {
    id: `catalog-${provider.id}`,
    label: () => provider.name,
    Content: (props) => <CatalogTab provider={provider} {...props} />,
  };
}

function CatalogTab({
  provider,
  onAdded,
}: AddFontTabProps & { provider: FontProvider<FontProviderId> }) {
  const [attempt, setAttempt] = useState(0);
  const loaded = use(loadProviderCatalog(provider));
  if (!loaded.ok) {
    return (
      <div className="grid justify-items-center gap-3 py-10 text-center">
        <p role="alert" className="text-sm text-destructive">
          {m.fonts_catalog_load_failed()}
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            forgetProviderCatalog(provider);
            setAttempt(attempt + 1);
          }}
        >
          {m.fonts_catalog_retry()}
        </Button>
      </div>
    );
  }
  return (
    <CatalogBrowser
      provider={provider}
      families={loaded.catalog.families}
      onAdded={onAdded}
    />
  );
}

function CatalogBrowser({
  provider,
  families,
  onAdded,
}: AddFontTabProps & {
  provider: FontProvider<FontProviderId>;
  families: readonly FontCatalogFamily[];
}) {
  const searchId = useId();
  const language = useSnapshot($project).valueOrThrow().bibliography.language;
  const languages = useMemo(
    () => catalogLanguageOptions(families, getLocale()),
    [families],
  );
  const categories = useMemo(() => catalogCategories(families), [families]);
  const [query, setQuery] = useState('');
  const [subset, setSubset] = useState(() => {
    const initial = subsetOfLanguage(language);
    return languages.some((it) => it.subset === initial) && initial
      ? initial
      : ALL;
  });
  const [category, setCategory] = useState(ALL);
  const [selected, setSelected] = useState<FontCatalogFamily>();
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const returnTo = useRef<string>(undefined);
  // The row chosen goes inert with the list, which would leave focus nowhere
  useLayoutEffect(() => {
    if (selected || returnTo.current === undefined) {
      return;
    }
    const row = [...(listRef.current?.querySelectorAll('button') ?? [])].find(
      (it) => it.dataset.family === returnTo.current,
    );
    returnTo.current = undefined;
    (row ?? searchRef.current)?.focus();
  }, [selected]);

  const deferredQuery = useDeferredValue(query);
  const results = useMemo(
    () =>
      searchFontCatalog(families, {
        query: deferredQuery,
        subset: subset === ALL ? undefined : subset,
        category: category === ALL ? undefined : category,
      }),
    [families, deferredQuery, subset, category],
  );

  const { fonts } = useProjectFonts();
  const added = useMemo(
    () =>
      new Set(
        fonts
          .filter((font) =>
            font.faces.some(
              ({ source }) =>
                source.kind === 'provider' && source.providerId === provider.id,
            ),
          )
          .map((font) => fontFamilyKey(font.family)),
      ),
    [fonts, provider.id],
  );

  const [samples] = useState(createSampleFonts);
  useEffect(() => () => samples.dispose(), [samples]);

  const scrollRef = useRef<HTMLDivElement>(null);
  const rows = useVirtualRows(scrollRef, results.length, ROW_HEIGHT);
  // A new filter starts from the top of what it finds
  useLayoutEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [results]);

  return (
    <div className="relative grid min-h-0 flex-1 grid-cols-1 grid-rows-[auto_auto_minmax(0,1fr)] gap-2 pt-2">
      <div inert={!!selected} className="flex flex-wrap gap-2">
        <div className="relative min-w-40 flex-1">
          <Search
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <label htmlFor={searchId} className="sr-only">
            {m.fonts_catalog_search_label()}
          </label>
          <Input
            ref={searchRef}
            id={searchId}
            type="search"
            autoComplete="off"
            spellCheck={false}
            placeholder={m.fonts_catalog_search_placeholder()}
            className="pl-8"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <Select value={subset} onValueChange={setSubset}>
          <SelectTrigger
            aria-label={m.fonts_catalog_language_label()}
            className="max-w-48"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>
              {m.fonts_catalog_language_all()}
            </SelectItem>
            {languages.map((it) => (
              <SelectItem key={it.subset} value={it.subset}>
                {it.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={category} onValueChange={setCategory}>
          <SelectTrigger
            aria-label={m.fonts_catalog_category_label()}
            className="max-w-48"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>
              {m.fonts_catalog_category_all()}
            </SelectItem>
            {categories.map((it) => (
              <SelectItem key={it} value={it}>
                {categoryLabel(it)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <p
        inert={!!selected}
        aria-live="polite"
        className="text-xs text-muted-foreground"
      >
        {m.fonts_catalog_result_count({
          count: results.length.toLocaleString(getLocale()),
        })}
      </p>
      <div
        ref={scrollRef}
        inert={!!selected}
        className="overflow-auto overscroll-contain rounded-md border scrollbar-stable"
      >
        {results.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">
            {m.fonts_catalog_no_results()}
          </p>
        ) : (
          <ul
            ref={listRef}
            className="relative"
            style={{ height: rows.totalHeight }}
            aria-label={provider.name}
          >
            {results.slice(rows.start, rows.end).map((family, i) => {
              const index = rows.start + i;
              return (
                <CatalogRow
                  key={family.family}
                  provider={provider}
                  family={family}
                  index={index}
                  count={results.length}
                  visible={
                    index >= rows.visibleStart && index < rows.visibleEnd
                  }
                  added={added.has(fontFamilyKey(family.family))}
                  samples={samples}
                  onSelect={() => setSelected(family)}
                />
              );
            })}
          </ul>
        )}
      </div>
      {selected && (
        <div className="absolute inset-0 bg-background pt-2">
          <CatalogFamilyDetail
            provider={provider}
            family={selected}
            subset={subset === ALL ? undefined : subset}
            samples={samples}
            onBack={() => {
              returnTo.current = selected.family;
              setSelected(undefined);
            }}
            onAdded={onAdded}
          />
        </div>
      )}
    </div>
  );
}

function CatalogRow({
  provider,
  family,
  index,
  count,
  visible,
  added,
  samples,
  onSelect,
}: {
  provider: FontProvider;
  family: FontCatalogFamily;
  index: number;
  count: number;
  /** In view, so that its sample is loaded. */
  visible: boolean;
  added: boolean;
  samples: SampleFonts;
  onSelect: () => void;
}) {
  const face = useMemo(() => previewFaceOf(family), [family]);
  // The name is the sample, so that a provider that cuts a font down to a
  // text sends only its letters
  const text = family.family;
  const url = provider.buildStylesheetUrl({
    families: [sampleCss2Family(family.family, face)],
    ...(provider.features.textSubset && { text }),
  });
  const sample = useSampleFont(samples, visible ? url : undefined, face, text);
  const styles = isVariableFamily(family)
    ? m.fonts_catalog_variable()
    : m.fonts_catalog_styles_count({ count: staticFacesOf(family).length });

  return (
    <li
      className="absolute inset-x-0"
      style={{ top: index * ROW_HEIGHT, height: ROW_HEIGHT }}
      aria-setsize={count}
      aria-posinset={index + 1}
    >
      <button
        type="button"
        data-family={family.family}
        onClick={onSelect}
        className="grid size-full grid-cols-1 content-center gap-0.5 border-b px-3 text-left outline-none hover:bg-accent focus-visible:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        <span
          className="block truncate text-2xl leading-8 transition-colors data-[state=loaded]:text-foreground text-muted-foreground"
          data-state={sample.state}
          style={
            sample.state === 'loaded'
              ? {
                  fontFamily: `"${sample.family}"`,
                  fontStyle: face.style,
                  fontWeight: face.axes.wght,
                }
              : undefined
          }
        >
          {family.family}
        </span>
        <span className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
          <span className="truncate">
            {categoryLabel(family.category)} · {styles}
          </span>
          {added && (
            <span className="shrink-0 rounded bg-muted px-1.5 text-foreground">
              {m.fonts_catalog_added()}
            </span>
          )}
        </span>
      </button>
    </li>
  );
}
