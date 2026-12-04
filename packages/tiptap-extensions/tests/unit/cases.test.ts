import { PubExtensions } from '../../src/index';
import { suites } from '../../testdata/cases/suites';
import { createNodeDriver } from '../../testing/node-driver';
import { describeCases } from '../../testing/vitest';

describeCases(
  { name: 'node' },
  () => createNodeDriver([PubExtensions.configure({})]),
  suites,
);
