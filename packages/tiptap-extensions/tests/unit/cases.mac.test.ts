import { vi } from 'vitest';

import { PubExtensions } from '../../src/index';
import { suites } from '../../testdata/cases/suites';
import { createNodeDriver } from '../../testing/node-driver';
import { describeCases } from '../../testing/vitest';

// Key bindings read the platform as their modules load and as an editor is
// made, so it has to be set before anything is imported.
vi.hoisted(() => {
  Object.defineProperty(navigator, 'platform', {
    value: 'MacIntel',
    configurable: true,
  });
});

describeCases(
  { name: 'node', platform: 'mac' },
  () => createNodeDriver([PubExtensions.configure({})]),
  suites,
);
