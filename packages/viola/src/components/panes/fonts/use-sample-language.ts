import { useSnapshot } from 'valtio';

import { getLocale } from '../../../generated/paraglide/runtime';
import { $project } from '../../../stores/accessors';

/** The language to show samples of fonts in: the book's, or the UI's until it has one. */
export function useSampleLanguage(): string {
  const { language } = useSnapshot($project).valueOrThrow().bibliography;
  return language?.trim() || getLocale();
}
