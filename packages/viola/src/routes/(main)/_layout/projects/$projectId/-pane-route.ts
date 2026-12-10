import { redirect, stripSearchParams } from '@tanstack/react-router';

import {
  type PaneViewDefinition,
  pickPaneView,
} from '../../../../../libs/pane-view';
import { $projects, $ui } from '../../../../../stores/accessors';
import { openProject } from '../../../../../stores/actions/open-project';
import type { ProjectId } from '../../../../../stores/proxies/project';
import type { PaneContent, PaneInit } from '../../../../../stores/proxies/ui';

/**
 * Options of a route that opens a pane of the project, with the view the pane
 * keeps in the URL query. The pane gets the view the URL asks for as its
 * properties, since it renders before the route's match settles.
 */
export function paneRoute<
  S extends Record<string, unknown>,
  P extends { projectId: string } = { projectId: string },
>({
  definition,
  pane,
  besideEditor,
  keepIfShown = true,
}: {
  definition: PaneViewDefinition<S>;
  /** May throw a redirect, once the project is open. */
  pane: (route: { params: P; view: S }) => PaneInit;
  besideEditor?: boolean;
  keepIfShown?: boolean | ((tab: PaneContent) => boolean);
}) {
  const show = (params: P, validated: Record<string, unknown>) =>
    $ui.showPane(pane({ params, view: pickPaneView(definition, validated) }), {
      besideEditor,
      keepIfShown,
    });
  return {
    validateSearch: definition.schema,
    search: {
      middlewares: [
        stripSearchParams<Partial<S>>(definition.defaults as never),
      ],
    },
    // Runs again on each change of the view in the URL, which must not wait
    // for the project that is already open.
    beforeLoad: ({
      params,
      search: validated,
      preload,
    }: {
      params: P;
      search: S;
      preload: boolean;
    }): Promise<void> | undefined => {
      if (preload) {
        return;
      }
      if ($projects.currentProjectId === params.projectId) {
        show(params, validated);
        return;
      }
      return (async () => {
        try {
          await openProject(params.projectId as ProjectId);
        } catch {
          throw redirect({ to: '/' });
        }
        show(params, validated);
      })();
    },
  };
}
