import { useEffect, useId, useMemo, useState } from 'react';
import { useSnapshot } from 'valtio';

import { Button } from '@v/ui/button';
import { Input } from '@v/ui/input';
import { Label } from '@v/ui/label';
import { Skeleton } from '@v/ui/skeleton';
import { m } from '../../../generated/paraglide/messages';
import { findFamilyConflict } from '../../../libs/fonts/family-conflicts';
import { addStylesheetImport } from '../../../libs/fonts/font-css';
import { readProjectFonts } from '../../../libs/fonts/project-fonts';
import { matchFontProvider } from '../../../libs/fonts/provider';
import {
  loadStylesheetTree,
  type StylesheetTreeFailure,
} from '../../../libs/fonts/stylesheet-tree';
import {
  importsStylesheetUrl,
  parseStylesheetUrl,
  StylesheetTooLargeError,
  type StylesheetUrlProblem,
} from '../../../libs/fonts/stylesheet-url';
import { FONT_STYLESHEET_PATH } from '../../../libs/user-stylesheets/config';
import { $sandbox } from '../../../stores/accessors';
import { addFontStylesheetImport } from '../../../stores/actions/fonts';
import { fontProviders } from '../../../stores/font-providers';
import { loadFontStylesheet } from '../../../stores/project-fonts';
import type { AddFontTabProps } from './add-font-tabs';
import { FamilyConflictNotice } from './family-conflict-notice';
import { faceLabel, hostOf } from './labels';
import { NestedImportProblems } from './nested-import-problems';
import { useProjectFonts, useThemeFonts } from './use-project-fonts';

const CHECK_DELAY_MS = 500;

type Fetched =
  | { url: string; state: 'loading' }
  | {
      url: string;
      state: 'loaded';
      css: string[];
      failures: StylesheetTreeFailure[];
    }
  | { url: string; state: 'failed'; reason: string };

function urlProblemMessage(problem: StylesheetUrlProblem) {
  switch (problem) {
    case 'empty':
      return undefined;
    case 'invalid':
      return m.fonts_add_url_invalid();
    case 'scheme':
      return m.fonts_add_url_not_https();
    case 'credentials':
      return m.fonts_add_url_credentials();
    case 'too-long':
      return m.fonts_add_url_too_long();
  }
}

function fetchFailureReason(error: unknown) {
  if (error instanceof StylesheetTooLargeError) {
    return m.fonts_add_url_reason_too_large();
  }
  if (error instanceof DOMException && error.name === 'TimeoutError') {
    return m.fonts_add_url_reason_timeout();
  }
  // What fetch rejects with for a response without CORS headers, as for a
  // server that cannot be reached; the two are not told apart
  if (error instanceof TypeError) {
    return m.fonts_add_url_reason_blocked();
  }
  return error instanceof Error ? error.message : String(error);
}

/** Fetches an external stylesheet, with those it imports, once its URL has stayed the same a while. */
function useFetchedStylesheet(url: string | undefined): Fetched | undefined {
  const [fetched, setFetched] = useState<Fetched>();
  useEffect(() => {
    if (!url) {
      return;
    }
    let cancelled = false;
    setFetched({ url, state: 'loading' });
    const timer = setTimeout(() => {
      void loadStylesheetTree(url, loadFontStylesheet).then(
        ({ sheets, failures }) => {
          if (cancelled) {
            return;
          }
          const failure = failures.find((it) => it.url === url);
          setFetched(
            failure?.kind === 'fetch'
              ? {
                  url,
                  state: 'failed',
                  reason: fetchFailureReason(failure.error),
                }
              : {
                  url,
                  state: 'loaded',
                  css: sheets.map((it) => it.css),
                  failures,
                },
          );
        },
      );
    }, CHECK_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [url]);
  return fetched?.url === url ? fetched : undefined;
}

export function AddFontUrlTab({ onAdded }: AddFontTabProps) {
  const inputId = useId();
  const descriptionId = useId();
  const entryContext =
    useSnapshot($sandbox).valueOrThrow().vivliostyleConfig.entryContext || '';
  const project = useProjectFonts();
  const themeFonts = useThemeFonts();
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const parsed = parseStylesheetUrl(input);
  const url = parsed.ok ? parsed.url : undefined;
  const provider = url ? matchFontProvider(fontProviders, url) : undefined;
  // A provider's families are known from its URL, without fetching
  const fetched = useFetchedStylesheet(provider ? undefined : url);
  const css = fetched?.state === 'loaded' ? fetched.css : undefined;

  const fonts = useMemo(() => {
    if (!url) {
      return [];
    }
    let importer: string;
    try {
      importer = addStylesheetImport('', url);
    } catch {
      return [];
    }
    return readProjectFonts([{ path: FONT_STYLESHEET_PATH, css: importer }], {
      providers: fontProviders,
      entryContext,
      fetchedStylesheets: css === undefined ? undefined : new Map([[url, css]]),
    }).fonts;
  }, [url, css, entryContext]);

  const added =
    !!url &&
    project.stylesheets.some(
      (it) => it.effective && importsStylesheetUrl(it.url, url),
    );
  const loading =
    !provider && !!url && (!fetched || fetched.state === 'loading');
  const canAdd = !!url && !added && !loading && !busy;
  const problem = parsed.ok ? undefined : urlProblemMessage(parsed.problem);

  const handleAdd = async () => {
    if (!url) {
      return;
    }
    setBusy(true);
    setFailed(false);
    try {
      await addFontStylesheetImport(url);
      onAdded();
    } catch (error) {
      console.error(error);
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="grid grid-cols-1 gap-4 pt-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (canAdd) {
          void handleAdd();
        }
      }}
    >
      <div className="grid gap-1.5">
        <Label htmlFor={inputId}>{m.fonts_add_url_label()}</Label>
        <Input
          id={inputId}
          type="url"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          placeholder="https://"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          aria-invalid={!!problem}
          aria-describedby={descriptionId}
        />
        <p id={descriptionId} className="text-xs text-muted-foreground">
          {m.fonts_add_url_description()}
        </p>
        {problem && <p className="text-xs text-destructive">{problem}</p>}
      </div>
      {url && (
        <section
          aria-live="polite"
          className="grid grid-cols-1 gap-2 rounded-md border p-3"
        >
          <p className="text-sm font-medium">
            {provider
              ? m.fonts_add_url_provider({ provider: provider.provider.name })
              : m.fonts_add_url_external({ host: hostOf(url) })}
          </p>
          {added && (
            <p className="text-xs text-muted-foreground">
              {m.fonts_add_url_already_added()}
            </p>
          )}
          {loading && (
            <div role="status" className="grid gap-1">
              <span className="sr-only">{m.fonts_add_url_checking()}</span>
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-4 w-1/3" />
            </div>
          )}
          {fetched?.state === 'failed' && (
            <p className="text-xs text-destructive">
              {m.fonts_add_url_unreadable({ reason: fetched.reason })}
            </p>
          )}
          {!loading && fetched?.state !== 'failed' && fonts.length === 0 && (
            <p className="text-xs text-destructive">
              {m.fonts_add_url_no_fonts()}
            </p>
          )}
          {fetched?.state === 'loaded' && (
            <NestedImportProblems
              failures={fetched.failures.map((it) =>
                it.kind === 'fetch'
                  ? {
                      url: it.url,
                      kind: it.kind,
                      message: fetchFailureReason(it.error),
                    }
                  : it,
              )}
            />
          )}
          {fonts.length > 0 && (
            <ul className="grid grid-cols-1 gap-2">
              {fonts.map((font) => {
                const conflict = added
                  ? undefined
                  : findFamilyConflict(font.family, font.faces[0].source, {
                      projectFonts: project.fonts,
                      themeFonts,
                    });
                const faces = [
                  ...new Set(font.faces.map((it) => faceLabel(it.descriptors))),
                ];
                return (
                  <li key={font.family} className="grid gap-0.5">
                    <span className="truncate text-sm">{font.family}</span>
                    <span className="text-xs text-muted-foreground">
                      {faces.join(', ')}
                    </span>
                    {conflict && (
                      <FamilyConflictNotice
                        conflict={conflict}
                        renamable={false}
                      />
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
      {failed && (
        <p role="alert" className="text-sm text-destructive">
          {m.fonts_add_failed()}
        </p>
      )}
      <div className="flex justify-end">
        <Button type="submit" disabled={!canAdd}>
          {m.fonts_add_submit()}
        </Button>
      </div>
    </form>
  );
}
