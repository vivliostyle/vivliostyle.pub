import { invariant } from 'outvariant';

import type { Css2Family } from '../../libs/fonts/css2';
import { readExternalStylesheetFonts } from '../../libs/fonts/external-stylesheets';
import { fontFaceFromMetadata } from '../../libs/fonts/face-from-metadata';
import type { FontMetadata } from '../../libs/fonts/file/metadata';
import {
  addFontCopy,
  addFontFace,
  addStylesheetImport,
  type FontFaceInput,
} from '../../libs/fonts/font-css';
import {
  type ProjectFontFace,
  type ProjectFontRemoval,
  removeProjectFont,
  swapProjectFontFaces,
  updateProjectFontFace,
} from '../../libs/fonts/project-fonts';
import {
  type CopySelection,
  copyFontFaces,
  copySelectionTokens,
  EmptyFontCopyError,
  providerFaceStylesheetUrl,
} from '../../libs/fonts/provider-copy';
import { setProviderFamily } from '../../libs/fonts/provider-imports';
import {
  FONT_STYLESHEET_PATH,
  insertThemeStylesheetEntry,
} from '../../libs/user-stylesheets/config';
import { $project, $sandbox, $theme } from '../accessors';
import { type FontProviderId, fontProviders } from '../font-providers';
import { loadFontStylesheet } from '../project-fonts';

/**
 * Rewrites the project's font stylesheet with `edit`. The stylesheet is
 * created and listed in the config's `theme` on the first edit, so that
 * projects made before fonts could be added get it as well.
 */
export async function editFontStylesheet(edit: (css: string) => string) {
  const $$project = $project.valueOrThrow();
  const $$theme = $theme.valueOrThrow();
  const $$sandbox = $sandbox.valueOrThrow();
  await $$project.setupPromise;
  await $$theme.addLeadingStylesheet(FONT_STYLESHEET_PATH);
  const stylesheet = $$theme.stylesheets.find(
    (it) => it.path === FONT_STYLESHEET_PATH,
  );
  invariant(stylesheet, 'The font stylesheet is not loaded');
  // Before the config changes, so that an edit that throws leaves it alone
  const css = edit(stylesheet.css);

  const registered = [$$sandbox.vivliostyleConfig.theme ?? []].flat().length;
  const entries = insertThemeStylesheetEntry(
    $$sandbox.vivliostyleConfig.theme,
    FONT_STYLESHEET_PATH,
  );
  if (entries.length !== registered) {
    $$sandbox.updateVivliostyleConfig((config) => {
      config.theme = insertThemeStylesheetEntry(
        config.theme,
        FONT_STYLESHEET_PATH,
      );
    });
  }

  $$theme.updateStylesheet(FONT_STYLESHEET_PATH, css);
  // Written at once: a font edit is a single action, and the config already
  // lists the stylesheet, which must not be left behind its content.
  $$theme.flushStylesheetEdits();
}

/**
 * Removes fonts from the project's font stylesheet. `readFrom` is the
 * stylesheet the fonts were read from; the font files stay.
 */
export async function removeProjectFonts(
  removal: ProjectFontRemoval<FontProviderId>,
  readFrom: string,
) {
  await editFontStylesheet((css) =>
    removeProjectFont(css, removal, {
      path: FONT_STYLESHEET_PATH,
      readFrom,
      providers: fontProviders,
    }),
  );
}

/**
 * Changes descriptors of a face of the project's font stylesheet; `null`
 * removes one. `readFrom` is the stylesheet the face was read from.
 */
export async function updateProjectFontFaceDescriptors(
  face: ProjectFontFace<FontProviderId>,
  readFrom: string,
  descriptors: Readonly<Record<string, string | null>>,
) {
  await editFontStylesheet((css) =>
    updateProjectFontFace(
      css,
      face,
      { descriptors },
      { path: FONT_STYLESHEET_PATH, readFrom },
    ),
  );
}

/** Swaps the places of two faces in the project's font stylesheet. */
export async function swapProjectFontFaceOrder(
  a: ProjectFontFace<FontProviderId>,
  b: ProjectFontFace<FontProviderId>,
  readFrom: string,
) {
  await editFontStylesheet((css) =>
    swapProjectFontFaces(css, a, b, { path: FONT_STYLESHEET_PATH, readFrom }),
  );
}

export type CompositeFontPart =
  | { kind: 'face'; face: FontFaceInput }
  | {
      kind: 'provider-copy';
      /** A face that a provider's stylesheet the project imports brings in. */
      face: ProjectFontFace<FontProviderId>;
      family: string;
      /** The weight, style and width of the composite. */
      descriptors: Readonly<Record<string, string>>;
      selection: CopySelection;
    };

/**
 * Adds the parts of a composite font to the project's font stylesheet, in
 * order, in one edit. A provider's face is copied from its stylesheet,
 * fetched once here; the copy then uses the URLs of the files as written.
 */
export async function addCompositeFontParts(
  parts: readonly CompositeFontPart[],
) {
  const project = $project.valueOrThrow();
  const inputs = await Promise.all(
    parts.map(async (part) => {
      if (part.kind === 'face') {
        return part;
      }
      const { face, family, descriptors, selection } = part;
      const provider = fontProviders.find(
        (it) =>
          face.source.kind === 'provider' && it.id === face.source.providerId,
      );
      const url = provider && providerFaceStylesheetUrl(face, provider);
      invariant(url, 'Not a face of a provider: %s', face.family);
      const faces = copyFontFaces(await loadFontStylesheet(url), {
        baseUrl: url,
        family,
        descriptors,
        selection,
      });
      if (faces.length === 0) {
        throw new EmptyFontCopyError(face.family);
      }
      return {
        kind: 'copy' as const,
        copy: { url, selection: copySelectionTokens(selection), faces },
      };
    }),
  );
  // Another project may have been opened during the fetch
  invariant($project.value() === project, 'The project is no longer open');
  await editFontStylesheet((css) =>
    inputs.reduce(
      (out, input) =>
        input.kind === 'face'
          ? addFontFace(out, input.face)
          : addFontCopy(out, input.copy),
      css,
    ),
  );
}

/** Adds uploaded font files to the project as faces of `family`, in one edit. */
export async function addFontAssets(
  family: string,
  assets: readonly { path: string; metadata: FontMetadata }[],
) {
  const entryContext =
    $sandbox.valueOrThrow().vivliostyleConfig.entryContext || '';
  const faces = assets.map(({ path, metadata }) =>
    fontFaceFromMetadata(metadata, {
      family,
      assetPath: path,
      stylesheetPath: FONT_STYLESHEET_PATH,
      entryContext,
    }),
  );
  await editFontStylesheet((css) => faces.reduce(addFontFace, css));
}

/** Imports an external stylesheet into the project's font stylesheet. */
export async function addFontStylesheetImport(url: string) {
  await editFontStylesheet((css) => addStylesheetImport(css, url));
}

/** The external stylesheets that the current project's fonts come from. */
export async function readProjectExternalStylesheetFonts() {
  return readExternalStylesheetFonts(
    $theme.valueOrThrow().stylesheets.map(({ path, css }) => ({ path, css })),
    {
      providers: fontProviders,
      entryContext:
        $sandbox.valueOrThrow().vivliostyleConfig.entryContext || '',
      loadStylesheet: loadFontStylesheet,
    },
  );
}

/**
 * Makes the project's font stylesheet ask the provider for `family` as given,
 * with the provider's other families in the same `@import`.
 */
export async function setProviderFontFamily(
  providerId: FontProviderId,
  family: Css2Family,
) {
  const provider = fontProviders.find((it) => it.id === providerId);
  invariant(provider, 'Unknown font provider: %s', providerId);
  await editFontStylesheet((css) => setProviderFamily(css, family, provider));
}
