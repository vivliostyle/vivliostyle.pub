import {
  type ExternalStylesheetFonts,
  listExternalStylesheetFonts,
} from '../../libs/fonts/external-stylesheets';
import { isFetchableStylesheetUrl } from '../../libs/fonts/host-font-css';
import { readProjectFonts } from '../../libs/fonts/project-fonts';
import { $cli, $sandbox, $theme } from '../accessors';
import { type FontProviderId, fontProviders } from '../font-providers';
import { loadFontStylesheet } from '../project-fonts';

function downloadFile({
  name,
  mimeType,
  content,
}: {
  name: string;
  mimeType: string;
  content: Uint8Array;
}) {
  const blob = new Blob([new Uint8Array(content)], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

async function readExternalStylesheetFonts(): Promise<
  ExternalStylesheetFonts<FontProviderId>[]
> {
  const stylesheets = $theme
    .valueOrThrow()
    .stylesheets.map(({ path, css }) => ({ path, css }));
  const options = {
    providers: fontProviders,
    entryContext: $sandbox.valueOrThrow().vivliostyleConfig.entryContext || '',
  };
  const unknownUrls = readProjectFonts(stylesheets, options)
    .stylesheets.filter(
      ({ url, effective, provider }) =>
        effective && !provider && isFetchableStylesheetUrl(url),
    )
    .map(({ url }) => url);
  const fetchedStylesheets = new Map(
    await Promise.all(
      unknownUrls.map(
        async (url) =>
          [url, await loadFontStylesheet(url).catch(() => '')] as const,
      ),
    ),
  );
  return listExternalStylesheetFonts(
    readProjectFonts(stylesheets, { ...options, fetchedStylesheets }),
  );
}

/**
 * Resolves with the external stylesheets the project's fonts come from: an
 * EPUB may not load a stylesheet from outside it, so those fonts do not work
 * in the EPUB.
 */
export async function exportEpub(): Promise<{
  externalStylesheets: ExternalStylesheetFonts<FontProviderId>[];
}> {
  // Started before the build so that it reads the stylesheets that are built
  const externalStylesheets = readExternalStylesheetFonts();
  const cli = await $cli.valueOrThrow().createRemotePromise();
  const content = await cli.buildEpub();
  downloadFile({
    name: 'publication.epub',
    mimeType: 'application/epub+zip',
    content,
  });
  return { externalStylesheets: await externalStylesheets };
}

export async function exportWebPub() {
  const cli = await $cli.valueOrThrow().createRemotePromise();
  const content = await cli.buildWebPub();
  downloadFile({
    name: 'publication.zip',
    mimeType: 'application/zip',
    content,
  });
}

export async function exportProjectZip() {
  const cli = await $cli.valueOrThrow().createRemotePromise();
  const content = await cli.exportProjectZip();
  downloadFile({
    name: 'project.zip',
    mimeType: 'application/zip',
    content,
  });
}
