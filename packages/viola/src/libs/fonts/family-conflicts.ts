import type { ProjectFont, ProjectFontSource } from './project-fonts';

export interface FamilyConflict<ProviderId extends string> {
  family: string;
  /** The project's faces of the family that come from elsewhere, one per source. */
  sources: ProjectFontSource<ProviderId>[];
  /** The theme package defines the family as well. */
  theme: boolean;
}

/**
 * Faces of one family from the same place are faces of one font: the files
 * uploaded to the project, one provider, one stylesheet.
 */
function originOf(source: ProjectFontSource<string>): string {
  switch (source.kind) {
    case 'asset':
      return 'asset';
    case 'provider':
      return `provider:${source.providerId}`;
    case 'external':
      return `external:${source.url}`;
    case 'local':
      return `local:${source.name}`;
  }
}

// CSS matches family names case-insensitively, after reading escapes and spaces
const familyKey = (family: string) =>
  family.trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * Whether adding faces of `family` from `source` would mix them with another
 * font of the same name: faces of the project from another source, or any of
 * the theme package's, which the project's would take the place of.
 */
export function findFamilyConflict<ProviderId extends string>(
  family: string,
  source: ProjectFontSource<ProviderId>,
  {
    projectFonts,
    themeFonts = [],
  }: {
    projectFonts: readonly ProjectFont<ProviderId>[];
    themeFonts?: readonly ProjectFont<string>[];
  },
): FamilyConflict<ProviderId> | undefined {
  const key = familyKey(family);
  const origin = originOf(source);
  const sources = new Map<string, ProjectFontSource<ProviderId>>();
  for (const font of projectFonts) {
    if (familyKey(font.family) !== key) {
      continue;
    }
    for (const face of font.faces) {
      const faceOrigin = originOf(face.source);
      if (faceOrigin !== origin && !sources.has(faceOrigin)) {
        sources.set(faceOrigin, face.source);
      }
    }
  }
  const theme = themeFonts.some((font) => familyKey(font.family) === key);
  if (sources.size === 0 && !theme) {
    return;
  }
  return { family: family.trim(), sources: [...sources.values()], theme };
}
