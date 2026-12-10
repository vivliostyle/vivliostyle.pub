import { proxy, snapshot, subscribe } from 'valtio';
import { subscribeKey } from 'valtio/utils';

import {
  composeHostFontRules,
  createStylesheetLoader,
  extractHostFontRules,
  type HostFontReservedFace,
  type HostFontSheet,
  type HostFontStylesheetFailure,
  parseFontFamilyList,
  syncRules,
  type UnresolvedFontRule,
} from '../libs/fonts/host-font-css';
import { readBoundedText } from '../libs/fonts/stylesheet-url';
import { $projects } from './accessors';
import type { Project } from './proxies/project';

/** What of the current project's fonts the app's document could not take on. */
export const projectFontStyles = proxy({
  unresolved: [] as UnresolvedFontRule[],
  failures: [] as HostFontStylesheetFailure[],
  reserved: [] as HostFontReservedFace[],
  /** The content of each external stylesheet fetched, by the URL the CSS names it by. */
  fetched: {} as Record<string, string>,
  /** The document's font rules may not yet be those of the project's CSS. */
  pending: false,
});

// The project's fonts reach every screen, so a face named as one of these would replace the app's own text.
// These are the variables the app's text takes its fonts from today; when the app's font definitions change,
// list here the variables it then uses.
function appFontFamilies() {
  const style = getComputedStyle(document.documentElement);
  return ['--font-sans', '--font-mono'].flatMap((name) =>
    parseFontFamilyList(style.getPropertyValue(name)),
  );
}

const STYLESHEET_TIMEOUT_MS = 20_000;

export const loadFontStylesheet = createStylesheetLoader({
  fetchText: async (url) => {
    const response = await fetch(url, {
      credentials: 'omit',
      signal: AbortSignal.timeout(STYLESHEET_TIMEOUT_MS),
    });
    if (!response.ok) {
      throw new Error(`${response.status} ${response.statusText}`);
    }
    return await readBoundedText(response);
  },
});

// A font file replaced at the same path gets a new URL; the document would
// otherwise keep the font it loaded from the old one.
const fileVersions = new WeakMap<object, number>();
let lastFileVersion = 0;
function versionOf(file: object) {
  let version = fileVersions.get(file);
  if (version === undefined) {
    version = ++lastFileVersion;
    fileVersions.set(file, version);
  }
  return version;
}

const encodePath = (path: string) =>
  path.split('/').map(encodeURIComponent).join('/');

function attachProjectFonts(project: Project): () => void {
  const reservedFamilies = appFontFamilies();
  projectFontStyles.pending = true;
  const sheet = new CSSStyleSheet();
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  let rules: string[] = [];
  let disposed = false;
  let seq = 0;
  let lastInputs:
    | {
        run: number;
        stylesheets: unknown;
        installPromise: unknown;
        entryContext: string;
        assets: Map<string, unknown>;
      }
    | undefined;

  const refresh = async () => {
    const { theme, sandbox } = project;
    if (disposed || !sandbox) {
      return;
    }
    // A snapshot keeps its identity until a stylesheet changes
    const { stylesheets } = snapshot(theme);
    const { installPromise } = theme;
    const entryContext = sandbox.vivliostyleConfig.entryContext || '';
    // Inputs recorded by a run that a later one superseded may not be what the sheet shows
    if (
      lastInputs?.run === seq &&
      lastInputs.stylesheets === stylesheets &&
      lastInputs.installPromise === installPromise &&
      lastInputs.entryContext === entryContext &&
      [...lastInputs.assets].every(
        ([path, file]) => sandbox.files[path] === file,
      )
    ) {
      return;
    }
    const run = ++seq;
    projectFontStyles.pending = true;
    const installed = await installPromise;
    if (disposed || run !== seq) {
      return;
    }
    const sheets: HostFontSheet[] = [
      ...(installed
        ? [
            {
              kind: 'package' as const,
              packageName: installed.packageName,
              css: installed.bundledCss,
            },
          ]
        : []),
      ...stylesheets.map(({ path, css }) => ({
        kind: 'project' as const,
        path,
        css,
      })),
    ];
    const extracted = extractHostFontRules(sheets, {
      entryContext,
      reservedFamilies,
      // Addressed to this project, so that no other project's file of the same path answers
      assetUrl: ({ path, urlPath }) => {
        const url = `/vivliostyle/p/${project.projectId}/${encodePath(urlPath)}`;
        const file = sandbox.files[path];
        return file ? `${url}?v=${versionOf(file)}` : url;
      },
    });
    lastInputs = {
      run,
      stylesheets,
      installPromise,
      entryContext,
      assets: new Map(extracted.assets.map((it) => [it, sandbox.files[it]])),
    };
    const fetched: Record<string, string> = {};
    const composed = await composeHostFontRules(
      extracted.parts,
      async (url) => {
        const css = await loadFontStylesheet(url);
        fetched[url] = css;
        return css;
      },
      { reservedFamilies },
    );
    if (disposed || run !== seq) {
      return;
    }
    if (composed.failures.length > 0) {
      // The loader throttles retries, so the next change of the project may try again
      lastInputs = undefined;
    }
    rules = syncRules(sheet, rules, composed.rules);
    projectFontStyles.unresolved = extracted.unresolved;
    projectFontStyles.failures = composed.failures;
    projectFontStyles.reserved = composed.reserved;
    projectFontStyles.fetched = fetched;
    projectFontStyles.pending = false;
  };

  let unsubscribeFiles: (() => void) | undefined;
  const watchSandbox = () => {
    unsubscribeFiles?.();
    unsubscribeFiles =
      project.sandbox && subscribe(project.sandbox.files, refresh);
    refresh();
  };
  const unsubscribes = [
    subscribe(project.theme, refresh),
    subscribeKey(project, 'sandbox', watchSandbox),
    () => unsubscribeFiles?.(),
  ];
  watchSandbox();

  return () => {
    disposed = true;
    for (const unsubscribe of unsubscribes) {
      unsubscribe();
    }
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter(
      (it) => it !== sheet,
    );
    projectFontStyles.unresolved = [];
    projectFontStyles.failures = [];
    projectFontStyles.reserved = [];
    projectFontStyles.fetched = {};
    projectFontStyles.pending = false;
  };
}

/**
 * Gives the app's document the fonts of the project on view, for the editor
 * and every other screen that shows text in them.
 */
export function startProjectFonts(): () => void {
  // Node, where tests run the stores, has no document to give the fonts to
  if (typeof document === 'undefined') {
    return () => {};
  }
  let attached: { project: Project; detach: () => void } | undefined;
  const update = () => {
    const id = $projects.currentProjectId;
    const project = (id && $projects.value[id]) || undefined;
    if (attached?.project === project) {
      return;
    }
    attached?.detach();
    attached = project && { project, detach: attachProjectFonts(project) };
  };
  const unsubscribe = subscribe($projects, update);
  update();
  return () => {
    unsubscribe();
    attached?.detach();
    attached = undefined;
  };
}
