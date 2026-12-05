import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { useSnapshot } from 'valtio';

import { Loader2 } from '@v/ui/icon';
import { m } from '../../generated/paraglide/messages';
import { usePromiseState } from '../../hooks/use-promise-state';
import { $project, $theme } from '../../stores/accessors';
import { createPane, PaneContainer, ScrollOverflow } from './util';

type CustomCssPaneProperty = object;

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

function Content(_: CustomCssPaneProperty) {
  const { projectId } = useSnapshot($project).valueOrThrow();
  // The pane survives navigating to another project's custom CSS route, and
  // the editor state it seeded from the previous project must not carry over.
  return <ProjectCustomCssContent key={projectId} />;
}

function ProjectCustomCssContent() {
  const themeSnap = useSnapshot($theme).valueOrThrow();
  const [stylesheetPath] = useState(() => themeSnap.stylesheets[0]?.path);
  const [css, setCssState] = useState(
    () => themeSnap.stylesheets[0]?.css ?? '',
  );
  const { value: installedTheme } = usePromiseState(themeSnap.installPromise);
  const { language } = useSnapshot($project).valueOrThrow().bibliography;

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
      <Suspense
        fallback={
          <div className="grid place-items-center py-8">
            <Loader2 className="size-8 animate-spin text-gray-300" />
          </div>
        }
      >
        <ThemeCssEditor
          css={css}
          themeCss={installedTheme?.bundledCss}
          language={language}
          onCssChange={setCss}
        />
      </Suspense>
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
