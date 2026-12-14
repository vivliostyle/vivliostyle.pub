import { subscribe } from 'valtio';

import { $limits, $session } from '../accessors';

/** Keeps the limits to those the API server gives the signed-in user. */
export function startLimits(): () => void {
  let signedIn: { api: unknown; userId: string | undefined } | undefined;
  // Bumped on every change of who is signed in, so an answer for an earlier
  // session never lands
  let generation = 0;
  const update = () => {
    const { status, api, user } = $session;
    if (status !== 'authenticated') {
      if (signedIn) {
        signedIn = undefined;
        generation++;
      }
      $limits.apply({});
      return;
    }
    if (signedIn?.api === api && signedIn.userId === user?.id) {
      return;
    }
    signedIn = { api, userId: user?.id };
    const current = ++generation;
    $limits.apply({});
    api.account().then(
      (account) => {
        if (current === generation) {
          $limits.apply(account.limits);
        }
      },
      (error) => {
        console.warn('Could not read the limits; using the defaults', error);
      },
    );
  };
  const unsubscribe = subscribe($session, update);
  update();
  return () => {
    unsubscribe();
    generation++;
  };
}
