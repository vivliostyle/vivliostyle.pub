import { createFileRoute } from '@tanstack/react-router';

import { $ui } from '../../../stores/accessors';
import { discoverProjects } from '../../../stores/actions/discover-projects';
import type { OfficialTemplateId } from '../../../stores/catalog';
import { Project } from '../../../stores/proxies/project';

type NewProjectSearch = { template?: OfficialTemplateId };

export function validateNewProjectSearch(
  search: Record<string, unknown>,
): NewProjectSearch {
  const template: OfficialTemplateId =
    search.template === 'blank' ? 'blank' : 'basic';
  return { template };
}

export const Route = createFileRoute('/(main)/_layout/new-project')({
  validateSearch: validateNewProjectSearch,
  component: () => null,
  beforeLoad: async ({ preload, search }) => {
    if (preload) {
      return;
    }
    await discoverProjects();
    Project.createDraftProject();
    $ui.showPane({
      type: 'new-project',
      initialTemplate: search.template,
    });
  },
  onLeave: () => {
    void Project.disposeDraftProject();
  },
});
