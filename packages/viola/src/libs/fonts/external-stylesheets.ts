import type { ProjectFonts } from './project-fonts';

export interface ExternalStylesheetFonts<ProviderId extends string> {
  url: string;
  providerId?: ProviderId;
  /** Empty when what the stylesheet defines is not known, as for one not fetched. */
  families: string[];
}

/**
 * The external stylesheets that the project's fonts are imported through,
 * each with the families it brings in. An import the browser ignores brings
 * in nothing, so it is left out.
 */
export function listExternalStylesheetFonts<ProviderId extends string>({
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
