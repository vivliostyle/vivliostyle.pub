import {
  createFileRoute,
  Outlet,
  stripSearchParams,
} from '@tanstack/react-router';
import { use } from 'react';
import * as v from 'valibot';

import { Layout } from '../../components/layout';
import { definePaneView } from '../../libs/pane-view';
import { ensureExtensionsActivated } from '../../stores/actions/extension';

// The pane shown as the dedicated modal, on any page
const modalView = definePaneView({
  modal: { schema: v.nullable(v.string()), default: null },
});

export const Route = createFileRoute('/(main)/_layout')({
  component: AppLayoutView,
  validateSearch: modalView.schema,
  search: {
    middlewares: [stripSearchParams(modalView.defaults)],
  },
});

function AppLayoutView() {
  use(ensureExtensionsActivated());

  return (
    <Layout>
      <Outlet />
    </Layout>
  );
}
