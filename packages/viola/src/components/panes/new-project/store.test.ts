import { createInjector } from 'bunshi';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ThemeInstallationResult } from '../../../stores/proxies/theme';
import { NewProjectPaneScope, TemplateStoreMolecule } from './store';

const bunko = '@vivliostyle/theme-bunko';
const techbook = '@vivliostyle/theme-techbook';

const { draft, withTemplateSource } = vi.hoisted(() => ({
  draft: { current: undefined as unknown },
  withTemplateSource: vi.fn(),
}));

vi.mock('../../../stores/accessors', () => ({
  $draftProject: {
    value: () => draft.current,
    valueOrThrow: () => draft.current,
  },
}));
vi.mock('../../../stores/actions/resolve-template-source', () => ({
  withTemplateSource,
}));

const installed = (packageName: string) =>
  Promise.resolve<ThemeInstallationResult | undefined>({
    packageName,
    bundledCss: '',
  });

function createDraft({ failing = [] as string[] } = {}) {
  const theme = {
    installPromise: installed('@vivliostyle/theme-base'),
    install(packageName: string) {
      const previous = this.installPromise;
      this.installPromise = failing.includes(packageName)
        ? Promise.resolve().then(() => {
            this.installPromise = previous;
            return undefined;
          })
        : installed(packageName);
    },
  };
  return {
    theme,
    bibliography: { language: 'fr' as string | undefined },
    setupPromise: Promise.resolve(),
    sandboxPromise: Promise.resolve({
      cli: { createRemotePromise: async () => ({ setupTemplate: vi.fn() }) },
    }),
  };
}

function createStore() {
  const [{ templateStoreProxy }] = createInjector().use(TemplateStoreMolecule, [
    NewProjectPaneScope,
    undefined,
  ]);
  return templateStoreProxy;
}

const setUpTemplates = () =>
  withTemplateSource.mock.calls.map(([{ template }]) => template);

describe('new project template store', () => {
  beforeEach(() => {
    withTemplateSource.mockReset().mockResolvedValue(undefined);
    draft.current = createDraft();
  });

  it('returns to the basic template when the theme that provides the selected one changes', async () => {
    const store = createStore();
    await store.selectTheme(techbook);
    await store.selectTemplate(`${techbook}/default`);
    expect(setUpTemplates()).toEqual([
      expect.objectContaining({ packageName: techbook }),
    ]);

    await store.selectTheme(bunko);
    expect(store.selected).toBe('basic');

    await store.selectTheme(techbook);
    expect(store.selected).toBe('basic');
  });

  it('keeps a common template when the theme changes', async () => {
    const store = createStore();
    await store.selectTemplate('blank');
    await store.selectTheme(techbook);
    expect(store.selected).toBe('blank');
    expect(setUpTemplates()).toEqual(['blank']);
  });

  it('returns to the previous theme when the install fails', async () => {
    draft.current = createDraft({ failing: [bunko] });
    const store = createStore();
    await store.selectTheme(techbook);
    const selection = store.selectTheme(bunko);
    await store.selectTemplate(`${bunko}/default`);
    await selection;
    expect(store.selectedTheme).toBe(techbook);
    expect(store.selected).toBe('basic');
  });

  it('sets up one template at a time and skips those no longer selected', async () => {
    const first = Promise.withResolvers<void>();
    withTemplateSource.mockReturnValueOnce(first.promise);
    const store = createStore();
    const selections = [store.selectTemplate('basic')];
    await vi.waitFor(() => expect(setUpTemplates()).toEqual(['basic']));
    selections.push(
      store.selectTemplate(`${techbook}/default`),
      store.selectTemplate('blank'),
    );
    first.reject(new Error('no longer relevant'));
    await Promise.all(selections);
    expect(setUpTemplates()).toEqual(['basic', 'blank']);
  });

  it('takes the language of the template at once, and gives it back', async () => {
    const project = createDraft();
    draft.current = project;
    const pending = Promise.withResolvers<void>();
    withTemplateSource.mockReturnValueOnce(pending.promise);
    const store = createStore();
    const selections = [
      store.selectTemplate('basic'),
      store.selectTemplate('basic-ja'),
    ];
    await vi.waitFor(() => expect(project.bibliography.language).toBe('ja'));
    selections.push(store.selectTemplate('blank'));
    await vi.waitFor(() => expect(project.bibliography.language).toBe('fr'));
    pending.resolve();
    await Promise.all(selections);
  });

  it('reports a failure to set up the selected template', async () => {
    withTemplateSource.mockRejectedValueOnce(new Error('offline'));
    await expect(createStore().selectTemplate('basic')).rejects.toThrow(
      'offline',
    );
  });
});
