import type { ExternalStylesheetFonts } from '../../libs/fonts/external-stylesheets';
import { $cli } from '../accessors';
import type { FontProviderId } from '../font-providers';
import { readProjectExternalStylesheetFonts } from './fonts';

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

/**
 * Resolves with the external stylesheets the project's fonts come from: an
 * EPUB may not use a stylesheet from outside it, so those fonts are not in the
 * EPUB.
 */
export async function exportEpub(): Promise<{
  externalStylesheets: ExternalStylesheetFonts<FontProviderId>[];
}> {
  // Started before the build so that it reads the stylesheets that are built
  const externalStylesheets = readProjectExternalStylesheetFonts().catch(
    (error) => {
      // The notice is secondary; the EPUB is still exported without it
      console.error(error);
      return [];
    },
  );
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
