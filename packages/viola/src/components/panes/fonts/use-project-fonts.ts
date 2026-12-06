import { use, useMemo } from 'react';
import { useSnapshot } from 'valtio';

import { readProjectFonts } from '../../../libs/fonts/project-fonts';
import { $sandbox, $theme } from '../../../stores/accessors';
import { fontProviders } from '../../../stores/font-providers';
import { projectFontStyles } from '../../../stores/project-fonts';

/**
 * The fonts of the project's stylesheets, with the families of the external
 * stylesheets the app's document has fetched.
 */
export function useProjectFonts() {
  const { stylesheets } = useSnapshot($theme).valueOrThrow();
  const sandboxSnap = useSnapshot($sandbox).valueOrThrow();
  const { fetched } = useSnapshot(projectFontStyles);
  const entryContext = sandboxSnap.vivliostyleConfig.entryContext || '';
  return useMemo(
    () =>
      readProjectFonts(stylesheets, {
        providers: fontProviders,
        entryContext,
        fetchedStylesheets: new Map(Object.entries(fetched)),
      }),
    [stylesheets, entryContext, fetched],
  );
}

/** The fonts of the installed theme package. Suspends while it installs. */
export function useThemeFonts() {
  const themeSnap = useSnapshot($theme).valueOrThrow();
  const installed = themeSnap.installPromise
    ? use(themeSnap.installPromise)
    : undefined;
  const css = installed?.bundledCss;
  // The package's own files are never project files, whatever the context
  return useMemo(
    () =>
      css
        ? readProjectFonts([{ path: '', css }], {
            providers: fontProviders,
            entryContext: '',
          }).fonts
        : [],
    [css],
  );
}

/** Project paths of the font files that some face of the project uses. */
export function usedFontAssetPaths(
  fonts: ReturnType<typeof useProjectFonts>['fonts'],
): Set<string> {
  const paths = new Set<string>();
  for (const font of fonts) {
    for (const { source } of font.faces) {
      if (source.kind === 'asset') {
        paths.add(source.path);
      }
    }
  }
  return paths;
}
