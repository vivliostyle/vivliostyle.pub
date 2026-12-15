import { Hono } from 'hono';
import { describeRoute } from 'hono-openapi';

import type { AuthEnv } from '../deps';
import { jsonContent } from '../http-helpers';
import { type Account, AccountSchema } from '../schemas';

export function accountRoutes() {
  const app = new Hono<AuthEnv>();

  app.get(
    '/account',
    describeRoute({
      tags: ['account'],
      summary: 'Account',
      description:
        "Returns what the server applies to the authenticated user's account, such as the limits on what they write. A limit left out is up to the client.",
      security: [{ bearerAuth: [] }],
      responses: {
        200: {
          description: 'Account',
          content: jsonContent(AccountSchema),
        },
      },
    }),
    // The reference server enforces no limits.
    (c) => c.json({ limits: {} } satisfies Account, 200),
  );

  return app;
}
