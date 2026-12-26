import {
  type FontFamilyName,
  familyEntry,
  fontFamilyKey,
} from './font-family-value';
import type { HostFontSheetRef } from './host-font-css';
import type { ProjectFont, ProjectFontFace } from './project-fonts';
import type { UsedFontFamily } from './used-families';

export type FontFamilyCandidateGroupId = 'project' | 'theme' | 'installed';

export interface FontFamilyCandidate {
  entry: FontFamilyName;
  /**
   * Whether the app's document can draw the family, to show its name in; an
   * installed font is drawn as the device has it, if at all.
   */
  loaded: boolean;
  /** Only fonts installed on the device back the family, which other devices may lack. */
  installed: boolean;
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
  /** Named in the project's `font-family` values. */
  usedFamilies?: readonly UsedFontFamily[];
}

/**
 * The families that the project's `font-family` values name and that
 * neither the project nor the theme defines. Only the fonts installed on a
 * device can draw them, and only there.
 */
export function findInstalledFontFamilies(
  usedFamilies: readonly UsedFontFamily[],
  definedFonts: readonly ProjectFont<string>[],
): UsedFontFamily[] {
  const defined = new Set(
    definedFonts.map(({ family }) => fontFamilyKey(family)),
  );
  return usedFamilies.filter(({ name }) => !defined.has(fontFamilyKey(name)));
}

/**
 * The families a `font-family` value can pick from: those the project
 * defines, then those the theme package defines, then the installed ones the
 * project names. A family both define is offered as the project's, since its
 * rules come later in the cascade.
 */
export function collectFontFamilyCandidates<ProviderId extends string>({
  projectFonts,
  themeFonts,
  unloadedRules = [],
  failedStylesheets = [],
  usedFamilies = [],
}: FontFamilyCandidateSources<ProviderId>): FontFamilyCandidateGroup[] {
  const failed = new Set(failedStylesheets);
  // A copy reads as one face that spans several rules, any of which may be unloaded
  const isLoaded =
    (origin: 'project' | 'theme') =>
    ({ rule, source }: ProjectFontFace<ProviderId>) =>
      !unloadedRules.some(
        ({ sheet, start }) =>
          (origin === 'theme'
            ? sheet.kind === 'package'
            : sheet.kind === 'project' && sheet.path === rule.path) &&
          start >= rule.start &&
          start < rule.end,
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
        entry: familyEntry(family),
        loaded: faces.some(isLoaded(origin)),
        installed: faces.every(({ source }) => source.kind === 'local'),
      });
    }
    return candidates;
  };

  return [
    { id: 'project', candidates: familiesOf(projectFonts, 'project') },
    { id: 'theme', candidates: familiesOf(themeFonts, 'theme') },
    {
      id: 'installed',
      candidates: findInstalledFontFamilies(usedFamilies, [
        ...projectFonts,
        ...themeFonts,
      ]).map(({ name }) => ({
        entry: familyEntry(name),
        loaded: true,
        installed: true,
      })),
    },
  ];
}
