import { createFileRoute, Outlet } from '@tanstack/react-router';
import { use } from 'react';
import * as v from 'valibot';

import { Layout } from '../../components/layout';
import { ensureExtensionsActivated } from '../../stores/actions/extension';

export const Route = createFileRoute('/(main)/_layout')({
  component: AppLayoutView,
  validateSearch: v.object({
    // The pane shown as the dedicated modal, on any page
    modal: v.fallback(v.optional(v.string()), undefined),
  }),
});

function AppLayoutView() {
  use(ensureExtensionsActivated());

  return (
    <Layout>
      <Outlet />
    </Layout>
  );
}
