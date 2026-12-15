import { subscribe } from 'valtio';

import { $account, $session } from '../accessors';

/** Keeps the account to what the API server gives the signed-in user. */
export function startAccount(): () => void {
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
      $account.apply(undefined);
      return;
    }
    if (signedIn?.api === api && signedIn.userId === user?.id) {
      return;
    }
    signedIn = { api, userId: user?.id };
    const current = ++generation;
    $account.apply(undefined);
    api.account().then(
      (given) => {
        if (current === generation) {
          $account.apply(given);
        }
      },
      (error) => {
        console.warn('Could not read the account; using the defaults', error);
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
