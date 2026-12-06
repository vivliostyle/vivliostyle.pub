import { Hono } from 'hono';
import { describeRoute } from 'hono-openapi';

import type { AuthEnv } from '../deps';
import { jsonContent } from '../http-helpers';
import { LimitsSchema } from '../schemas';

export function limitsRoutes() {
  const app = new Hono<AuthEnv>();

  app.get(
    '/limits',
    describeRoute({
      tags: ['limits'],
      summary: 'Limits',
      description:
        'Returns the limits the server applies to what the authenticated user writes. A limit left out is up to the client.',
      security: [{ bearerAuth: [] }],
      responses: {
        200: {
          description: 'Limits',
          content: jsonContent(LimitsSchema),
        },
      },
    }),
    // The reference server enforces none of them.
    (c) => c.json({}, 200),
  );

  return app;
}
