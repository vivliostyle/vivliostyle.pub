import { releaseProxy } from 'comlink';
import { ref } from 'valtio';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

vi.mock('../router', () => ({
  router: { navigate: vi.fn() },
}));

vi.mock('../stores/actions/discover-projects', () => ({
  discoverProjects: vi.fn().mockResolvedValue(undefined),
}));

// Theme installation fetches from the npm registry; fail fast instead.
vi.mock('@v/theme-registry', () => ({
  buildTreeFromRegistry: vi.fn().mockRejectedValue(new Error('offline')),
  fetchPackageContent: vi.fn(),
  bundleCss: vi.fn(),
  fetchPackageDirectory: vi.fn(),
}));

// OPFS does not exist under Node. Drafts only need a directory-scoped
// key/value store, keyed by `<subPath>/<path>`.
const opfs = new Map<string, Uint8Array>();
vi.mock('@v/storage-providers', async (importOriginal) => {
  class MemoryOPFSStorageProvider {
    constructor(private readonly base: string) {}
    static async open({ subPath = '' }: { subPath?: string } = {}) {
      return new MemoryOPFSStorageProvider(subPath);
    }
    private resolve(path: string) {
      return [this.base, path].filter(Boolean).join('/');
    }
    async read(path: string) {
      const data = opfs.get(this.resolve(path));
      if (!data) {
        throw new Error(`Not found: ${path}`);
      }
      return data;
    }
    async write(path: string, data: Uint8Array) {
      opfs.set(this.resolve(path), data);
    }
    async remove(path: string) {
      const target = this.resolve(path);
      for (const key of [...opfs.keys()]) {
        if (key === target || key.startsWith(`${target}/`)) {
          opfs.delete(key);
        }
      }
    }
    async list() {
      return [];
    }
  }
  return {
    ...(await importOriginal<typeof import('@v/storage-providers')>()),
    OPFSStorageProvider: MemoryOPFSStorageProvider,
  };
});

import {
  buildTreeFromRegistry,
  bundleCss,
  fetchPackageDirectory,
} from '@v/theme-registry';
import { SandboxFile } from '../libs/sandbox/file';
import { $projects, $sandbox, $sandboxes } from '../stores/accessors';
import { createCloudProject } from '../stores/actions/cloud-project';
import { deleteLocalProject } from '../stores/actions/local-project';
import { openProject } from '../stores/actions/open-project';
import { register } from '../stores/actions/session';
import { setupProjectFromDraft } from '../stores/actions/setup-project-from-draft';
import { initStores } from '../stores/init';
import type { RemoteCli } from '../stores/proxies/cli';
import {
  draftProjectId,
  Project,
  type ProjectId,
} from '../stores/proxies/project';
import { Sandbox } from '../stores/proxies/sandbox';
import { buildTestServer } from './harness/server';
import { setupTestSession } from './harness/session';
import { bindApp } from './setup';

const settle = () => new Promise((resolve) => setTimeout(resolve));

describe('project disposal', () => {
  let teardownStores: () => void;
  beforeAll(() => {
    teardownStores = initStores();
  });
  afterAll(() => {
    teardownStores();
  });

  beforeEach(async () => {
    bindApp(buildTestServer().root);
    setupTestSession();
    await Promise.all(
      Object.values($projects.value).map((project) => project.dispose()),
    );
    for (const key of Object.keys($projects.entries)) {
      delete $projects.entries[key as ProjectId];
    }
    $projects.currentProjectId = null;
    opfs.clear();
  });

  it('unregisters the project and its sandbox and stops syncing changes', async () => {
    await register('alice', 'password123');
    const entry = await createCloudProject({ title: 'Disposable' });
    const project = await openProject(entry.projectId);
    const sandbox = project.sandbox;
    if (!sandbox) {
      throw new Error('sandbox is not ready');
    }
    expect($sandboxes.value[entry.projectId]).toBe(sandbox);

    await project.dispose();

    expect($projects.value[entry.projectId]).toBeUndefined();
    expect($sandboxes.value[entry.projectId]).toBeUndefined();
    await expect(sandbox.cli.createRemotePromise()).rejects.toThrowError(
      /disposed/,
    );

    project.bibliography.title = 'Edited after disposal';
    await settle();
    expect(sandbox.vivliostyleConfig.title).toBeUndefined();
  });

  it('keeps the hand-written CSS of an empty project in custom.css', async () => {
    const draft = Project.createDraftProject();
    await draft.setupPromise;

    expect(draft.sandbox?.vivliostyleConfig.theme).toEqual([
      '@vivliostyle/theme-base',
      './custom.css',
    ]);
    expect(draft.theme.stylesheets.map(({ path }) => path)).toEqual([
      'custom.css',
    ]);
    expect(Object.keys(draft.sandbox?.files ?? {})).not.toContain('style.css');
  });

  it('keeps what was entered before the draft was set up', async () => {
    const draft = Project.createDraftProject();
    draft.bibliography.title = 'Early title';
    draft.bibliography.language = 'fr';
    draft.theme.install('@vivliostyle/theme-bunko');
    const { installPromise } = draft.theme;
    await draft.setupPromise;

    expect(draft.bibliography).toMatchObject({
      title: 'Early title',
      language: 'fr',
    });
    expect(draft.theme.installPromise).toBe(installPromise);
  });

  it('disposes the previous draft when a new one is created', async () => {
    const first = Project.createDraftProject();
    await first.setupPromise;
    const firstSandbox = first.sandbox;
    if (!firstSandbox) {
      throw new Error('sandbox is not ready');
    }

    const second = Project.createDraftProject();
    await second.setupPromise;

    expect($projects.value[draftProjectId]).toBe(second);
    expect($sandboxes.value[draftProjectId]).toBe(second.sandbox);
    expect(second.sandbox?.instanceId).not.toBe(firstSandbox.instanceId);
    await expect(firstSandbox.cli.createRemotePromise()).rejects.toThrowError(
      /disposed/,
    );

    firstSandbox.files['stale.md'] = ref(
      new SandboxFile('text/markdown', 'stale'),
    );
    await settle();
    expect(opfs.has('draft/stale.md')).toBe(false);
  });

  it('discards the draft so that the next one starts from scratch', async () => {
    const first = Project.createDraftProject();
    await first.setupPromise;
    first.bibliography.title = 'Leftover';

    void Project.disposeDraftProject();
    expect($projects.value[draftProjectId]).toBeUndefined();

    const second = Project.createDraftProject();
    await second.setupPromise;

    expect($projects.value[draftProjectId]).toBe(second);
    expect($sandboxes.value[draftProjectId]).toBe(second.sandbox);
    expect(second.bibliography.title).toBe('');
  });

  it('finishes a write whose bytes are still resolving before the sandbox is disposed', async () => {
    const projectId = 'pendingwrite' as ProjectId;
    const sandbox = await Sandbox.createNewSandbox({ projectId });
    const file = new SandboxFile('text/markdown', '');
    const bytes = Promise.withResolvers<Uint8Array>();
    file.bytes = bytes.promise;
    sandbox.files['late.md'] = ref(file);
    await settle();

    let disposed = false;
    const disposal = sandbox.dispose().then(() => {
      disposed = true;
    });
    await settle();
    expect(disposed).toBe(false);

    bytes.resolve(new TextEncoder().encode('late'));
    await disposal;
    expect(opfs.has(`${projectId}/late.md`)).toBe(true);
  });

  it('disposes a project without waiting for its editors to be set up', async () => {
    type ContentEditor = Awaited<ReturnType<Project['setupContentEditor']>>;
    const projectId = 'slowsetup' as ProjectId;
    const sandbox = await Sandbox.createNewSandbox({ projectId });
    sandbox.updateVivliostyleConfig((config) => {
      config.entry = ['a.md'];
    });
    sandbox.files['a.md'] = ref(new SandboxFile('text/markdown', '# A'));
    const editorSetup = Promise.withResolvers<ContentEditor>();
    const setupContentEditor = vi
      .spyOn(Project.prototype, 'setupContentEditor')
      .mockReturnValue(editorSetup.promise);
    try {
      const project = Project.createProjectFromSandbox({
        projectId,
        sandboxPromise: Promise.resolve(sandbox),
      });
      await vi.waitFor(() => expect(setupContentEditor).toHaveBeenCalled());

      await project.dispose();
      expect($sandboxes.value[projectId]).toBeUndefined();

      const destroy = vi.fn();
      editorSetup.resolve({ destroy } as unknown as ContentEditor);
      await expect(project.setupPromise).rejects.toThrowError(/disposed/);
      expect(destroy).toHaveBeenCalledOnce();
    } finally {
      setupContentEditor.mockRestore();
    }
  });

  it('wakes a sandbox awaiter as soon as the project gets its sandbox', async () => {
    type ContentEditor = Awaited<ReturnType<Project['setupContentEditor']>>;
    const projectId = 'awaitedsandbox' as ProjectId;
    const sandbox = await Sandbox.createNewSandbox({ projectId });
    sandbox.updateVivliostyleConfig((config) => {
      config.entry = ['a.md'];
    });
    sandbox.files['a.md'] = ref(new SandboxFile('text/markdown', '# A'));
    const sandboxSetup = Promise.withResolvers<Sandbox>();
    // Holds setup right after the sandbox is assigned, so no later write
    // wakes the awaiter in its place.
    const editorSetup = Promise.withResolvers<ContentEditor>();
    const setupContentEditor = vi
      .spyOn(Project.prototype, 'setupContentEditor')
      .mockReturnValue(editorSetup.promise);
    try {
      const project = Project.createProjectFromSandbox({
        projectId,
        sandboxPromise: sandboxSetup.promise,
      });
      $projects.currentProjectId = projectId;
      const awaited = $sandbox.awaiter({ timeout: 1000 });

      sandboxSetup.resolve(sandbox);

      await expect(awaited).resolves.toBe(sandbox);
      await project.dispose();
      editorSetup.resolve({ destroy: vi.fn() } as unknown as ContentEditor);
      await expect(project.setupPromise).rejects.toThrowError(/disposed/);
    } finally {
      setupContentEditor.mockRestore();
    }
  });

  it.each([
    'local',
    'remote',
  ])('creates a %s project from a template of a theme', async (source) => {
    if (source === 'remote') {
      await register('alice', 'password123');
    }
    const draft = Project.createDraftProject();
    await draft.setupPromise;
    Object.assign(draft.bibliography, {
      title: 'the title of mine',
      author: 'Me',
      language: 'fr',
    });
    const gutenberg = {
      specifier: '@vivliostyle/theme-gutenberg',
      import: 'alice.css',
    };
    const templateFiles = { 'vivliostyle.config.json': new Uint8Array() };
    vi.mocked(fetchPackageDirectory).mockResolvedValue(templateFiles);
    vi.mocked(buildTreeFromRegistry).mockResolvedValue({});
    vi.mocked(bundleCss).mockResolvedValue({
      code: new Uint8Array(),
    } as Awaited<ReturnType<typeof bundleCss>>);
    const saveMemory = vi
      .spyOn(Sandbox.prototype, 'saveMemoryToFileSystem')
      .mockImplementation(async function (this: Sandbox) {
        this.updateVivliostyleConfig((config) => {
          config.title = 'The Title of Mine';
          config.language = 'en';
          config.size = 'A5';
          config.theme = gutenberg;
          config.entry = [
            {
              rel: 'cover',
              path: 'cover.md',
              theme: [gutenberg, './cover.css'],
            },
            { rel: 'contents' },
          ];
        });
        await settle();
      });
    try {
      const existing = new Set(Object.keys($sandboxes.value));
      const creation = setupProjectFromDraft({
        template: {
          packageName: '@vivliostyle/theme-gutenberg',
          version: '3.1.1',
          path: './templates/alice',
        },
      });
      const sandbox = await vi.waitFor(() => {
        const created = Object.values($sandboxes.value).find(
          ({ projectId }) => !existing.has(projectId),
        );
        if (!created) {
          throw new Error('sandbox is not created yet');
        }
        return created;
      });
      const setupTemplate = vi.fn().mockResolvedValue(undefined);
      const fromJSON = vi.fn().mockResolvedValue(undefined);
      sandbox.cli.createRemoteResolver().resolve({
        setupTemplate,
        fromJSON,
        rm: vi.fn().mockResolvedValue(undefined),
        [releaseProxy]: vi.fn(),
      } as unknown as RemoteCli);

      await expect(creation).resolves.toMatchObject({ source });
      await settle();

      expect(fetchPackageDirectory).toHaveBeenLastCalledWith({
        packageName: '@vivliostyle/theme-gutenberg',
        version: '3.1.1',
        directory: './templates/alice',
      });
      const { template, theme } = setupTemplate.mock.calls[0][0];
      expect(theme).toBe('@vivliostyle/theme-gutenberg');
      expect(fromJSON).toHaveBeenCalledWith(templateFiles, template);
      expect(sandbox.vivliostyleConfig).toMatchObject({
        title: 'the title of mine',
        author: 'Me',
        language: 'fr',
        size: 'A5',
        theme: [gutenberg, './custom.css'],
        entry: [{ theme: [gutenberg, './cover.css'] }, { rel: 'contents' }],
      });
      expect(sandbox.files['custom.css']).toBeDefined();
      const expandedAt = setupTemplate.mock.invocationCallOrder[0];
      expect(
        fromJSON.mock.calls.some(
          ([files, dir], i) =>
            dir === '/workdir' &&
            'custom.css' in files &&
            fromJSON.mock.invocationCallOrder[i] > expandedAt,
        ),
      ).toBe(true);
      expect(bundleCss).toHaveBeenLastCalledWith(
        '@import "@vivliostyle/theme-gutenberg/alice.css";',
      );

      $projects.value[sandbox.projectId].theme.install(
        '@vivliostyle/theme-bunko',
      );
      await vi.waitFor(() =>
        expect(sandbox.vivliostyleConfig).toMatchObject({
          theme: ['@vivliostyle/theme-bunko', './custom.css'],
          entry: [
            { theme: ['@vivliostyle/theme-bunko', './cover.css'] },
            { rel: 'contents' },
          ],
        }),
      );
      await $projects.value[sandbox.projectId].dispose();
    } finally {
      saveMemory.mockRestore();
      vi.mocked(buildTreeFromRegistry).mockRejectedValue(new Error('offline'));
    }
  });

  it('removes a local project whose creation failed', async () => {
    const draft = Project.createDraftProject();
    await draft.setupPromise;
    const existing = new Set(Object.keys($sandboxes.value));

    const creation = setupProjectFromDraft({ template: 'blank' });
    const sandbox = await vi.waitFor(() => {
      const created = Object.values($sandboxes.value).find(
        ({ projectId }) => !existing.has(projectId),
      );
      if (!created) {
        throw new Error('sandbox is not created yet');
      }
      return created;
    });
    sandbox.cli.createRemoteResolver().resolve({
      setupTemplate: vi.fn().mockRejectedValue(new Error('template failed')),
      fromJSON: vi.fn().mockResolvedValue(undefined),
      [releaseProxy]: vi.fn(),
    } as unknown as RemoteCli);

    await expect(creation).rejects.toThrow();
    expect($projects.entries[sandbox.projectId]).toBeUndefined();
    expect(
      [...opfs.keys()].some((key) => key.startsWith(`${sandbox.projectId}/`)),
    ).toBe(false);
  });

  it('disposes the sandbox of a project deleted before its Project is registered', async () => {
    const projectId = 'halfcreated' as ProjectId;
    const sandbox = await Sandbox.createNewSandbox({ projectId });
    $projects.entries[projectId] = { projectId, source: 'local' };

    await deleteLocalProject(projectId);

    expect($sandboxes.value[projectId]).toBeUndefined();
    await expect(sandbox.cli.createRemotePromise()).rejects.toThrowError(
      /disposed/,
    );
    expect($projects.entries[projectId]).toBeUndefined();
  });

  it('drops a project whose setup failed so that a retry starts over', async () => {
    await register('alice', 'password123');
    const projectId = 'missingproject' as ProjectId;
    $projects.entries[projectId] = { projectId, source: 'remote' };

    await expect(openProject(projectId)).rejects.toThrow();

    expect($projects.value[projectId]).toBeUndefined();
    expect($sandboxes.value[projectId]).toBeUndefined();
  });
});
