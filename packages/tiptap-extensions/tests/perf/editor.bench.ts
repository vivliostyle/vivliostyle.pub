// @vitest-environment happy-dom

import { afterAll, bench, describe } from 'vitest';

import { documentLength } from '../../testdata/complexity/fixtures';
import {
  keystroke,
  load,
  pasteContent,
  save,
} from '../../testdata/complexity/operations';
import type { Session } from '../../testing/complexity';
import { pausableClock } from '../../testing/timing';

for (const operation of [load, keystroke, save, pasteContent]) {
  describe(operation.name, () => {
    const sessions: Session[] = [];
    afterAll(() => {
      for (const session of sessions) {
        session.close();
      }
    });
    for (const copies of [1, 8, 32]) {
      const clock = pausableClock();
      let session: Session | null = null;
      bench(
        `all notations ×${copies}`,
        async () => {
          let current = session;
          await clock.untimed(async () => {
            if (!current) {
              current = session = await operation.open(
                documentLength.subject(copies),
              );
              sessions.push(current);
            }
            await current.prepare?.();
          });
          await current?.run();
        },
        {
          now: clock.now,
          time: 200,
          iterations: 10,
          warmupTime: 0,
          warmupIterations: 2,
        },
      );
    }
  });
}
