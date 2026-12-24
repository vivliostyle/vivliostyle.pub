import { describe, expect, it, vi } from 'vitest';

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
  it('uses the blank template only when explicitly requested', () => {
    expect(validateNewProjectSearch({ template: 'blank' })).toEqual({
      template: 'blank',
    });
    expect(validateNewProjectSearch({ template: 'basic' })).toEqual({
      template: 'basic',
    });
    expect(validateNewProjectSearch({})).toEqual({ template: 'basic' });
    expect(validateNewProjectSearch({ template: 'unknown' })).toEqual({
      template: 'basic',
    });
  });
});
