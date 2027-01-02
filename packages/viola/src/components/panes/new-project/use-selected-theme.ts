import { useMolecule } from 'bunshi/react';
import { useSnapshot } from 'valtio';

import { usePromiseState } from '../../../hooks/use-promise-state';
import { $draftProject } from '../../../stores/accessors';
import { TemplateStoreMolecule } from './store';

/** The package name of the theme chosen in the form, or else the draft's own. */
export function useSelectedTheme(): string | undefined {
  const { templateStoreProxy } = useMolecule(TemplateStoreMolecule);
  const { selectedTheme } = useSnapshot(templateStoreProxy);
  const { theme } = useSnapshot($draftProject).valueOrThrow();
  const { value: installedTheme } = usePromiseState(theme.installPromise);
  return (
    selectedTheme ?? theme.installingPackageName ?? installedTheme?.packageName
  );
}
