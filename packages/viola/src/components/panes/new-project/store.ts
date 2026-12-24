import { createScope, molecule, use } from 'bunshi';
import { invariant } from 'outvariant';
import { proxy } from 'valtio';

import { $draftProject } from '../../../stores/accessors';
import { withTemplateSource } from '../../../stores/actions/resolve-template-source';
import {
  DEFAULT_TEMPLATE_ID,
  isOfficialTemplateId,
  officialTemplates,
} from '../../../stores/catalog';
import type { Project } from '../../../stores/proxies/project';
import { findTemplate } from './template-options';

export const NewProjectPaneScope = createScope(undefined);

function templateLanguage(value: string): string | undefined {
  const template = isOfficialTemplateId(value) && officialTemplates[value];
  return template && 'language' in template ? template.language : undefined;
}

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
    /** The theme chosen in the form; `undefined` while it is the draft's own. */
    selectedTheme: undefined as string | undefined,
    installTemplatePromise: undefined as Promise<void> | undefined,

    selectTemplate: (value: string): Promise<void> => {
      const project = $draftProject.valueOrThrow();
      const template = findTemplate(value);
      invariant(template, 'Template not found: %s', value);
      const store = templateStoreProxy;
      store.selected = value;
      const previousInstall = store.installTemplatePromise;
      const isCurrent = () =>
        store.selected === value && $draftProject.value() === project;
      const install = async () => {
        // Setup fills in the bibliography, so it would overwrite the language.
        await project.setupPromise;
        if (!isCurrent()) {
          return;
        }
        applyTemplateLanguage(project, templateLanguage(value));
        // Every setup empties and refills the same directories of the worker.
        await previousInstall?.catch(() => {});
        if (!isCurrent()) {
          return;
        }
        const sandbox = await project.sandboxPromise;
        const cli = await sandbox.cli.createRemotePromise();
        await withTemplateSource({ template, cli }, (source) =>
          cli.setupTemplate({
            title: 'Title',
            author: 'Author',
            language: 'en',
            template: source,
            theme: false,
          }),
        );
      };
      const promise = install().catch((error: unknown) => {
        // Leaving the pane discards the draft, which rejects the pending setup.
        if (isCurrent()) {
          throw error;
        }
      });
      store.installTemplatePromise = promise;
      return promise;
    },

    selectTheme: async (packageName: string): Promise<void> => {
      $draftProject.valueOrThrow().theme.install(packageName);
      templateStoreProxy.selectedTheme = packageName;
      await Promise.all([
        leaveTemplateOfOtherTheme(),
        revertThemeOnFailure(packageName),
      ]);
    },
  });

  const revertThemeOnFailure = async (packageName: string) => {
    const { theme } = $draftProject.valueOrThrow();
    const installed = await theme.installPromise;
    if (installed || templateStoreProxy.selectedTheme !== packageName) {
      return;
    }
    // A failed install leaves the draft on the theme it had before.
    const previous = await theme.installPromise;
    if (templateStoreProxy.selectedTheme === packageName) {
      templateStoreProxy.selectedTheme = previous?.packageName;
      await leaveTemplateOfOtherTheme();
    }
  };

  const leaveTemplateOfOtherTheme = async () => {
    const { selected, selectedTheme } = templateStoreProxy;
    const template = findTemplate(selected);
    if (
      typeof template === 'object' &&
      template.packageName !== selectedTheme
    ) {
      await templateStoreProxy.selectTemplate(DEFAULT_TEMPLATE_ID);
    }
  };

  return { templateStoreProxy };
});
