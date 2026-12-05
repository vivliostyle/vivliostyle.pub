import { createFileRoute } from '@tanstack/react-router';
import * as v from 'valibot';

const RouteSearchSchema = v.object({
  md: v.optional(v.string()),
  css: v.optional(v.string()),
  tab: v.optional(v.picklist(['tree', 'html', 'json'])),
});

// The view is in the lazy route, so that VFM and the panes it needs load
// only when the page is opened.
export const Route = createFileRoute('/debug/ast-viewer/')({
  validateSearch: RouteSearchSchema,
});
