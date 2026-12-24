import { describe, expect, it, vi } from 'vitest';

import { officialTemplates } from '../../../stores/catalog';
import { validateNewProjectSearch } from './new-project';

vi.mock('../../../stores/accessors', () => ({
  $ui: { showPane: vi.fn() },
}));
vi.mock('../../../stores/actions/discover-projects', () => ({
  discoverProjects: vi.fn(),
}));
vi.mock('../../../stores/proxies/project', () => ({
  Project: {
    createDraftProject: vi.fn(),
    disposeDraftProject: vi.fn(),
  },
}));

describe('new project search', () => {
  it.each(Object.keys(officialTemplates))('accepts the %s template', (id) => {
    expect(validateNewProjectSearch({ template: id })).toEqual({
      template: id,
    });
  });

  it.each([
    {},
    { template: 'unknown' },
    { template: 'toString' },
    { template: ['blank'] },
  ])('falls back to the basic template for %j', (search) => {
    expect(validateNewProjectSearch(search)).toEqual({ template: 'basic' });
  });
});
