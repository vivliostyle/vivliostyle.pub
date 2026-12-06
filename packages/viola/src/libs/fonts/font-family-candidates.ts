import {
  type FontFamilyEntry,
  fontFamilyKey,
  GENERIC_FONT_FAMILIES,
  genericEntry,
} from './font-family-value';
import type { HostFontSheetRef } from './host-font-css';
import type { ProjectFont, ProjectFontFace } from './project-fonts';

export type FontFamilyCandidateGroupId = 'project' | 'theme' | 'generic';

export interface FontFamilyCandidate {
  entry: FontFamilyEntry;
  /** Whether the app's document has a face of the family, to show its name in. */
  loaded: boolean;
}

export interface FontFamilyCandidateGroup {
  id: FontFamilyCandidateGroupId;
  candidates: FontFamilyCandidate[];
}

/** A rule of a stylesheet that the app's document did not take on. */
export interface UnloadedFontRule {
  sheet: HostFontSheetRef;
  start: number;
}

export interface FontFamilyCandidateSources<ProviderId extends string> {
  /** Read from the project's stylesheets. */
  projectFonts: readonly ProjectFont<ProviderId>[];
  /** Read from the theme package's bundled CSS. */
  themeFonts: readonly ProjectFont<ProviderId>[];
  unloadedRules?: readonly UnloadedFontRule[];
  /** External stylesheets the app's document failed to load. */
  failedStylesheets?: readonly string[];
}

/**
 * The families a `font-family` value can pick from: those the project
 * defines, those the theme package defines, then the generic families. A
 * family both define is offered as the project's, since its rules come later
 * in the cascade.
 */
export function collectFontFamilyCandidates<ProviderId extends string>({
  projectFonts,
  themeFonts,
  unloadedRules = [],
  failedStylesheets = [],
}: FontFamilyCandidateSources<ProviderId>): FontFamilyCandidateGroup[] {
  const unloaded = new Set(
    unloadedRules.map(({ sheet, start }) =>
      sheet.kind === 'package' ? `package:${start}` : `${sheet.path}:${start}`,
    ),
  );
  const failed = new Set(failedStylesheets);
  const isLoaded =
    (origin: 'project' | 'theme') =>
    ({ rule, source }: ProjectFontFace<ProviderId>) =>
      !unloaded.has(
        `${origin === 'theme' ? 'package' : rule.path}:${rule.start}`,
      ) &&
      !(
        (source.kind === 'provider' || source.kind === 'external') &&
        rule.kind === 'import' &&
        failed.has(source.url)
      );

  const seen = new Set<string>();
  const familiesOf = (
    fonts: readonly ProjectFont<ProviderId>[],
    origin: 'project' | 'theme',
  ): FontFamilyCandidate[] => {
    const candidates: FontFamilyCandidate[] = [];
    for (const { family, faces } of fonts) {
      const key = fontFamilyKey(family);
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      candidates.push({
        entry: { kind: 'family', name: family },
        loaded: faces.some(isLoaded(origin)),
      });
    }
    return candidates;
  };

  return [
    { id: 'project', candidates: familiesOf(projectFonts, 'project') },
    { id: 'theme', candidates: familiesOf(themeFonts, 'theme') },
    {
      id: 'generic',
      candidates: GENERIC_FONT_FAMILIES.map((name) => ({
        entry: genericEntry(name),
        loaded: true,
      })),
    },
  ];
}
