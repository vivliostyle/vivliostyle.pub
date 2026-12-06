import { createFileRoute } from '@tanstack/react-router';

import { themeCssEditorSearch } from '../../../../../components/theme-settings/view';
import { paneRoute } from './-pane-route';

export const Route = createFileRoute(
  '/(main)/_layout/projects/$projectId/custom-css',
)(
  paneRoute({
    search: themeCssEditorSearch,
    pane: ({ search }) => ({ type: 'custom-css', initialView: search }),
    besideEditor: true,
  }),
);
