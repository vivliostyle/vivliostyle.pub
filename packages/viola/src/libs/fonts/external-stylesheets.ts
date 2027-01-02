import {
  type ProjectFonts,
  type ReadProjectFontsOptions,
  readProjectFonts,
} from './project-fonts';
import {
  isFetchableStylesheetUrl,
  loadStylesheetTree,
} from './stylesheet-tree';

export interface ExternalStylesheetFonts<ProviderId extends string> {
  url: string;
  providerId?: ProviderId;
  /** Empty when what the stylesheet defines is not known, as for one that could not be fetched. */
  families: string[];
}

function listExternalStylesheetFonts<ProviderId extends string>({
  fonts,
  stylesheets,
}: ProjectFonts<ProviderId>): ExternalStylesheetFonts<ProviderId>[] {
  const byUrl = new Map<string, ExternalStylesheetFonts<ProviderId>>();
  for (const { url, effective, provider } of stylesheets) {
    if (effective && !byUrl.has(url)) {
      byUrl.set(url, {
        url,
        ...(provider && { providerId: provider.id }),
        families: [],
      });
    }
  }
  for (const { family, faces } of fonts) {
    for (const { rule, source } of faces) {
      if (
        rule.kind !== 'import' ||
        (source.kind !== 'provider' && source.kind !== 'external')
      ) {
        continue;
      }
      const entry = byUrl.get(source.url);
      if (entry && !entry.families.includes(family)) {
        entry.families.push(family);
      }
    }
  }
  return [...byUrl.values()];
}

/**
 * Lists the external stylesheets that the project's fonts are imported
 * through, each with the families it brings in. A provider's stylesheet names
 * its families in its URL; any other is fetched with `loadStylesheet`, and
 * so are those it imports, to read them. An import the browser ignores brings in nothing, so it is left out.
 */
export async function readExternalStylesheetFonts<ProviderId extends string>(
  stylesheets: readonly { path: string; css: string }[],
  {
    loadStylesheet,
    ...options
  }: Omit<ReadProjectFontsOptions<ProviderId>, 'fetchedStylesheets'> & {
    loadStylesheet: (url: string) => Promise<string>;
  },
): Promise<ExternalStylesheetFonts<ProviderId>[]> {
  const unknownUrls = readProjectFonts(stylesheets, options)
    .stylesheets.filter(
      ({ url, effective, provider }) =>
        effective && !provider && isFetchableStylesheetUrl(url),
    )
    .map(({ url }) => url);
  const fetchedStylesheets = new Map(
    await Promise.all(
      [...new Set(unknownUrls)].map(async (url) => {
        const { sheets } = await loadStylesheetTree(url, loadStylesheet);
        return [url, sheets.map((it) => it.css)] as const;
      }),
    ),
  );
  return listExternalStylesheetFonts(
    readProjectFonts(stylesheets, { ...options, fetchedStylesheets }),
  );
}
