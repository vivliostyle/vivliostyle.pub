import { createFileRoute, redirect } from '@tanstack/react-router';

import { ThemeCssEditorSearchSchema } from '../../../../../components/theme-settings/view';
import { $ui } from '../../../../../stores/accessors';
import { openProject } from '../../../../../stores/actions/open-project';
import type { ProjectId } from '../../../../../stores/proxies/project';

export const Route = createFileRoute(
  '/(main)/_layout/projects/$projectId/custom-css',
)({
  validateSearch: ThemeCssEditorSearchSchema,
  beforeLoad: async ({ params, preload, search }) => {
    if (preload) {
      return;
    }
    try {
      await openProject(params.projectId as ProjectId);
    } catch {
      throw redirect({ to: '/' });
    }
    $ui.showPane(
      { type: 'custom-css', initialSearch: search },
      { besideEditor: true, keepIfShown: true },
    );
  },
});
