import { createFileRoute } from '@tanstack/react-router';

import { themeCssEditorViewDefinition } from '../../../../../components/theme-settings/view';
import { paneRoute } from './-pane-route';

export const Route = createFileRoute(
  '/(main)/_layout/projects/$projectId/custom-css',
)(
  paneRoute({
    definition: themeCssEditorViewDefinition,
    pane: ({ view }) => ({ type: 'custom-css', initialView: view }),
    besideEditor: true,
  }),
);
