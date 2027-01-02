import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ProjectFontFace } from '../../libs/fonts/project-fonts';
import type { FontProviderId } from '../font-providers';
import { addCompositeFontParts } from './fonts';

const { stylesheetOf, state } = vi.hoisted(() => {
  const stylesheetOf = () => {
    const theme = {
      stylesheets: [] as { path: string; css: string }[],
      addLeadingStylesheet: async (path: string) => {
        theme.stylesheets.push({ path, css: '' });
      },
      updateStylesheet: (path: string, css: string) => {
        theme.stylesheets = [{ path, css }];
      },
      flushStylesheetEdits: () => {},
    };
    return { project: { setupPromise: Promise.resolve() }, theme };
  };
  return {
    stylesheetOf,
    state: {
      current: stylesheetOf(),
      fetched: Promise.withResolvers<string>(),
    },
  };
});

vi.mock('../accessors', () => {
  const getter = (read: () => unknown) => ({ value: read, valueOrThrow: read });
  return {
    $project: getter(() => state.current.project),
    $theme: getter(() => state.current.theme),
    $sandbox: getter(() => ({
      vivliostyleConfig: {},
      updateVivliostyleConfig: () => {},
    })),
  };
});
vi.mock('../project-fonts', () => ({
  loadFontStylesheet: () => state.fetched.promise,
}));

const face: ProjectFontFace<FontProviderId> = {
  family: 'Inter',
  source: {
    kind: 'provider',
    providerId: 'google',
    url: 'https://fonts.googleapis.com/css2?family=Inter',
  },
  rule: { path: 'fonts.css', kind: 'import', start: 0, end: 0 },
  descriptors: {},
};

const addInter = () =>
  addCompositeFontParts([
    {
      kind: 'provider-copy',
      face,
      family: 'Mix',
      descriptors: {},
      selection: 'all',
    },
  ]);

const INTER_CSS =
  '@font-face { font-family: Inter; src: url(https://example.com/a.woff2); }';

describe('addCompositeFontParts', () => {
  beforeEach(() => {
    state.current = stylesheetOf();
    state.fetched = Promise.withResolvers<string>();
  });

  it("writes the copy of a provider's face", async () => {
    const adding = addInter();
    state.fetched.resolve(INTER_CSS);
    await adding;
    expect(state.current.theme.stylesheets[0].css).toContain(
      'font-family: "Mix"',
    );
  });

  it('writes to no project once another is opened during the fetch', async () => {
    const before = state.current;
    const adding = addInter();
    state.current = stylesheetOf();
    state.fetched.resolve(INTER_CSS);
    await expect(adding).rejects.toThrow('no longer open');
    expect(before.theme.stylesheets).toEqual([]);
    expect(state.current.theme.stylesheets).toEqual([]);
  });
});
