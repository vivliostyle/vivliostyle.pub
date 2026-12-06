import { useMatch, useNavigate } from '@tanstack/react-router';
import { lazy, use, useCallback, useEffect, useMemo, useState } from 'react';
import { useSnapshot } from 'valtio';

import { m } from '../../generated/paraglide/messages';
import { collectFontFamilyCandidates } from '../../libs/fonts/font-family-candidates';
import { readProjectFonts } from '../../libs/fonts/project-fonts';
import { findCustomStylesheet } from '../../libs/user-stylesheets/config';
import { $project, $theme } from '../../stores/accessors';
import { fontProviders } from '../../stores/font-providers';
import { projectFontStyles } from '../../stores/project-fonts';
import type { FontFamilyPicker } from '../theme-settings/font-family-field';
import {
  isSameSearch,
  searchFromView,
  type ThemeCssEditorSearch,
  viewFromSearch,
} from '../theme-settings/view';
import { createPane, PaneContainer, ScrollOverflow } from './util';

type CustomCssPaneProperty = {
  /** The view the URL asked for when the pane opened. */
  initialSearch?: ThemeCssEditorSearch;
};

declare global {
  interface PanePropertyMap {
    'custom-css': CustomCssPaneProperty;
  }
}

export const Pane = createPane<CustomCssPaneProperty>({
  title: () => m.custom_css_pane_title(),
  content: (props) => (
    <ScrollOverflow>
      <PaneContainer fullWidth>
        <Content {...props} />
      </PaneContainer>
    </ScrollOverflow>
  ),
});

const ThemeCssEditor = lazy(() => import('../theme-settings'));

// The CSS code editor reports every keystroke; settings fields only finished values
const isTypingText = () =>
  document.activeElement instanceof HTMLElement &&
  document.activeElement.isContentEditable;

// Typing a search query would otherwise navigate on every keystroke.
const URL_UPDATE_DELAY = 300;

/**
 * Writes the view to the URL while the route of this pane is the current one.
 * The pane owns the view, since it stays open beside the preview while
 * another route is current; once its route is current again, a URL that
 * lacks the view gets it back.
 */
function useViewInUrl(
  projectId: string,
  initialSearch: ThemeCssEditorSearch = {},
) {
  const match = useMatch({
    from: '/(main)/_layout/projects/$projectId/custom-css',
    shouldThrow: false,
  });
  const search = match?.search;
  const [initialView] = useState(() => viewFromSearch(initialSearch));
  const [view, setView] = useState(initialView);
  const navigate = useNavigate();
  useEffect(() => {
    const next = searchFromView(view);
    if (!search || isSameSearch(search, next)) {
      return;
    }
    const timer = setTimeout(() => {
      void navigate({
        to: '/projects/$projectId/custom-css',
        params: { projectId },
        search: next,
        replace: true,
        resetScroll: false,
      });
    }, URL_UPDATE_DELAY);
    return () => clearTimeout(timer);
  }, [view, search, navigate, projectId]);
  return { initialView, onViewChange: setView };
}

/** Offers the fonts of the project and its theme to the `font-family` fields. */
function useFontFamilyPicker(
  projectId: string,
  themeCss: string | undefined,
): FontFamilyPicker {
  const { stylesheets } = useSnapshot($theme).valueOrThrow();
  const entryContext =
    useSnapshot($project).valueOrThrow().sandbox?.vivliostyleConfig
      .entryContext ?? '';
  const { unresolved, failures, fetched } = useSnapshot(projectFontStyles);
  const projectFonts = useMemo(
    () =>
      readProjectFonts(stylesheets, {
        providers: fontProviders,
        entryContext,
        fetchedStylesheets: new Map(Object.entries(fetched)),
      }).fonts,
    [stylesheets, entryContext, fetched],
  );
  // The package's own files are never project files, whatever the context
  const themeFonts = useMemo(
    () =>
      themeCss
        ? readProjectFonts([{ path: '', css: themeCss }], {
            providers: fontProviders,
            entryContext: '',
          }).fonts
        : [],
    [themeCss],
  );
  const groups = useMemo(
    () =>
      collectFontFamilyCandidates({
        projectFonts,
        themeFonts,
        unloadedRules: unresolved,
        failedStylesheets: failures.map((it) => it.url),
      }),
    [projectFonts, themeFonts, unresolved, failures],
  );
  const navigate = useNavigate();
  const openFontsPane = useCallback(() => {
    void navigate({ to: '/projects/$projectId/fonts', params: { projectId } });
  }, [navigate, projectId]);
  return useMemo(() => ({ groups, openFontsPane }), [groups, openFontsPane]);
}

function Content({ initialSearch }: CustomCssPaneProperty) {
  const { projectId } = useSnapshot($project).valueOrThrow();
  // The pane survives navigating to another project's custom CSS route, and
  // the editor state it seeded from the previous project must not carry over.
  return (
    <ProjectCustomCssContent
      key={projectId}
      projectId={projectId}
      initialSearch={initialSearch}
    />
  );
}

function ProjectCustomCssContent({
  projectId,
  initialSearch,
}: {
  projectId: string;
  initialSearch?: ThemeCssEditorSearch;
}) {
  const themeSnap = useSnapshot($theme).valueOrThrow();
  // The defaults of the settings come from the theme, so the editor shows
  // once it is installed rather than changing them under the user.
  const installedTheme = themeSnap.installPromise
    ? use(themeSnap.installPromise)
    : undefined;
  const { initialView, onViewChange } = useViewInUrl(projectId, initialSearch);
  const [stylesheet] = useState(() =>
    findCustomStylesheet(themeSnap.stylesheets),
  );
  const stylesheetPath = stylesheet?.path;
  const [css, setCssState] = useState(() => stylesheet?.css ?? '');
  const { language } = useSnapshot($project).valueOrThrow().bibliography;
  const fontFamilyPicker = useFontFamilyPicker(
    projectId,
    installedTheme?.bundledCss,
  );

  const setCss = useCallback(
    (next: string) => {
      setCssState(next);
      if (stylesheetPath) {
        $theme
          .valueOrThrow()
          .updateStylesheet(stylesheetPath, next, { debounce: isTypingText() });
      }
    },
    [stylesheetPath],
  );
  useEffect(() => {
    const theme = $theme.valueOrThrow();
    const flushWhenHidden = () => {
      if (document.visibilityState === 'hidden') {
        theme.flushStylesheetEdits();
      }
    };
    document.addEventListener('visibilitychange', flushWhenHidden);
    return () => {
      document.removeEventListener('visibilitychange', flushWhenHidden);
      theme.flushStylesheetEdits();
    };
  }, []);

  return (
    <div className="grid gap-2">
      <ThemeCssEditor
        css={css}
        themeCss={installedTheme?.bundledCss}
        language={language}
        onCssChange={setCss}
        initialView={initialView}
        onViewChange={onViewChange}
        fontFamilyPicker={fontFamilyPicker}
      />
      {/* Kept mounted while empty: a live region is announced when its text
          changes, not when it appears. */}
      <p className="text-sm text-destructive" aria-live="polite">
        {themeSnap.stylesheetBundleError?.kind === 'import' &&
          (themeSnap.stylesheetBundleError.target
            ? m.theme_import_error({
                target: themeSnap.stylesheetBundleError.target,
                message: themeSnap.stylesheetBundleError.message,
              })
            : m.theme_import_error_no_target({
                message: themeSnap.stylesheetBundleError.message,
              }))}
      </p>
    </div>
  );
}
