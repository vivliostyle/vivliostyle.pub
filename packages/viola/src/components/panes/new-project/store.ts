import { createScope, molecule, use } from 'bunshi';
import { invariant } from 'outvariant';
import { proxy } from 'valtio';

import { $draftProject } from '../../../stores/accessors';
import {
  type OfficialTemplateId,
  officialTemplates,
} from '../../../stores/catalog';
import type { Project } from '../../../stores/proxies/project';

export const NewProjectPaneScope = createScope(undefined);

export const TemplateStoreMolecule = molecule(() => {
  use(NewProjectPaneScope);

  let replacedLanguage: { from: string | undefined; to: string } | undefined;

  const applyTemplateLanguage = (
    { bibliography }: Project,
    language: string | undefined,
  ) => {
    if (replacedLanguage && bibliography.language === replacedLanguage.to) {
      bibliography.language = replacedLanguage.from;
    }
    replacedLanguage = undefined;
    if (language) {
      replacedLanguage = { from: bibliography.language, to: language };
      bibliography.language = language;
    }
  };

  const templateStoreProxy = proxy({
    selected: undefined as string | undefined,
    installTemplatePromise: undefined as Promise<void> | undefined,

    selectTemplate(value: string) {
      const project = $draftProject.valueOrThrow();
      const template = officialTemplates[value as OfficialTemplateId];
      invariant(template, 'Template not found: %s', value);
      this.selected = value;
      this.installTemplatePromise = (async () => {
        // Setup fills in the bibliography, so it would overwrite the language.
        await project.setupPromise;
        applyTemplateLanguage(
          project,
          'language' in template ? template.language : undefined,
        );
        const sandbox = await project.sandboxPromise;
        const cli = await sandbox.cli.createRemotePromise();
        await cli.setupTemplate({
          title: 'Title',
          author: 'Author',
          language: 'en',
          template: template.source,
          theme: false,
        });
      })().catch((error: unknown) => {
        // Leaving the pane discards the draft, which rejects the pending setup.
        if ($draftProject.value() === project) {
          throw error;
        }
      });
      return this.installTemplatePromise;
    },
  });

  return { templateStoreProxy };
});
