import { createFileRoute, redirect } from '@tanstack/react-router';

import {
  type EditPaneView,
  editPaneViewDefinition,
} from '../../../../../../components/panes/edit-view';
import { $content } from '../../../../../../stores/accessors';
import { paneRoute } from '../-pane-route';

export const Route = createFileRoute(
  '/(main)/_layout/projects/$projectId/edit/$',
)(
  paneRoute({
    definition: editPaneViewDefinition,
    pane: ({
      params,
      view,
    }: {
      params: { projectId: string; _splat?: string };
      view: EditPaneView;
    }) => {
      const contentId = $content
        .valueOrThrow()
        .getFileByFilename(params._splat || '')?.[0];
      if (!contentId) {
        throw redirect({
          to: '/projects/$projectId',
          params: { projectId: params.projectId },
        });
      }
      return { type: 'edit', contentId, mode: view.mode };
    },
  }),
);
