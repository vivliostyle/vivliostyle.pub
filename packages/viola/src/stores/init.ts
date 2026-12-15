import { unstable_enableOp } from 'valtio';

import { startProjectRelay } from '../client/project-relay';
import { startAccount } from './actions/account';
import { startProjectFonts } from './project-fonts';

export function initStores(): () => void {
  // valtio 2.2+ requires opting into op delivery for `subscribe` callbacks;
  // `Sandbox` reads the ops to mirror file changes into storage and the CLI
  // worker's memfs.
  unstable_enableOp();
  const stopProjectRelay = startProjectRelay();
  const stopProjectFonts = startProjectFonts();
  const stopAccount = startAccount();
  return () => {
    stopAccount();
    stopProjectFonts();
    stopProjectRelay();
    unstable_enableOp(false);
  };
}
