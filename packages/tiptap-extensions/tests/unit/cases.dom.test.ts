// @vitest-environment happy-dom

import { PubExtensions } from '../../src/index';
import { suites } from '../../testdata/cases/suites';
import { createDomDriver } from '../../testing/dom-driver';
import { describeCases } from '../../testing/vitest';

describeCases(
  { name: 'dom' },
  () => createDomDriver([PubExtensions.configure({})]),
  suites,
);
