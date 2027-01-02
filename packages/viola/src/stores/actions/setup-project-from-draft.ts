import {
  DEFAULT_PROJECT_AUTHOR,
  DEFAULT_PROJECT_TITLE,
} from '@vivliostyle/cli/constants';

import { generateProjectId } from '../../libs/generate-id';
import { $draftProject, $projects, $sandboxes, $session } from '../accessors';
import { Project, type ProjectEntry, type ProjectId } from '../proxies/project';
import { Sandbox } from '../proxies/sandbox';
import { discoverProjects } from './discover-projects';
import { deleteLocalProject } from './local-project';
import {
  type ThemeTemplate,
  withTemplateSource,
} from './resolve-template-source';

export interface SetupProjectFromDraftResult {
  projectId: ProjectId;
  source: 'local' | 'remote';
}

export async function setupProjectFromDraft({
  template,
}: {
  /** The id of an official template, or a template a theme package provides. */
  template: string | ThemeTemplate;
}): Promise<SetupProjectFromDraftResult> {
  const $$draftProject = $draftProject.valueOrThrow();

  $projects.currentProjectId = null;

  const useCloud = $session.status === 'authenticated';

  let projectId: ProjectId;
  let sandbox: Sandbox;
  let source: 'local' | 'remote';

  if (useCloud) {
    const record = await $session.api.createProject({
      title: $$draftProject.bibliography.title || undefined,
      author: $$draftProject.bibliography.author || undefined,
      language: $$draftProject.bibliography.language || undefined,
    });
    projectId = record.id as ProjectId;
    source = 'remote';
    try {
      sandbox = await Sandbox.createNewRemoteSandbox({
        projectId,
        api: $session.api,
      });
    } catch (err) {
      // The remote record exists but we never produced a local handle for
      // it, so roll it back to avoid leaving the user with an orphaned
      // cloud project from a transient client failure.
      await $session.api.deleteProject(projectId).catch(() => {});
      throw err;
    }
    // Seeded eagerly so the start pane reflects the new project before the
    // template install (and the trailing `discoverProjects()`) finishes.
    const entry: ProjectEntry = {
      projectId,
      source: 'remote',
      title: record.title,
      author: record.author,
      updatedAt: record.updatedAt,
    };
    $projects.entries[projectId] = entry;
  } else {
    projectId = generateProjectId();
    source = 'local';
    sandbox = await Sandbox.createNewSandbox({ projectId });
    const entry: ProjectEntry = {
      projectId,
      source: 'local',
      title: $$draftProject.bibliography.title || undefined,
      author: $$draftProject.bibliography.author || undefined,
      updatedAt: Date.now(),
    };
    $projects.entries[projectId] = entry;
  }

  let project: Project | undefined;
  try {
    const cli = await sandbox.cli.createRemotePromise();
    const themePackageName =
      typeof template === 'string'
        ? ((await $$draftProject.theme.installPromise)?.packageName ??
          '@vivliostyle/theme-base')
        : template.packageName;

    // Empty values would send `vivliostyle create` into its interactive
    // prompts, which never resolve inside the worker.
    const bibliography = {
      title: $$draftProject.bibliography.title || DEFAULT_PROJECT_TITLE,
      author: $$draftProject.bibliography.author || DEFAULT_PROJECT_AUTHOR,
      language: $$draftProject.bibliography.language || 'en',
    };
    // The initial files would otherwise land among those of the template.
    await sandbox.synced();
    await withTemplateSource({ template, cli }, (source) =>
      cli.setupTemplate({
        ...bibliography,
        template: source,
        theme: themePackageName,
      }),
    );
    await sandbox.saveMemoryToFileSystem();
    sandbox.completeTemplateFiles(bibliography);
    // The entry is listed before setup ends, so the user can delete it meanwhile.
    if ($sandboxes.value[projectId] !== sandbox) {
      throw new Error(`Project deleted during setup: ${projectId}`);
    }
    project = Project.createProjectFromSandbox({
      projectId,
      sandboxPromise: Promise.resolve(sandbox),
    });
    await project.setupPromise;
    await project.theme.installPromise;
    if ($projects.value[projectId] !== project) {
      throw new Error(`Project deleted during setup: ${projectId}`);
    }
  } catch (err) {
    await (project ?? sandbox).dispose();
    if (useCloud) {
      await $session.api.deleteProject(projectId).catch(() => {});
      delete $projects.entries[projectId];
    } else {
      await deleteLocalProject(projectId).catch(() => {});
    }
    throw err;
  }

  $projects.currentProjectId = projectId;
  await discoverProjects();

  return { projectId, source };
}
