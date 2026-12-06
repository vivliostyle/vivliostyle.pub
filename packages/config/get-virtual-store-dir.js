import fs from 'node:fs';
import path from 'node:path';

import { getProjectRoot } from './get-project-root.js';

// Agents in a sandbox make the virtual store a symlink out of the checkout.
// Vite loads dependencies by their real paths, and only from the directories
// that `server.fs.allow` lists.
export function getVirtualStoreDir() {
  return fs.realpathSync(path.join(getProjectRoot(), 'node_modules/.pnpm'));
}
