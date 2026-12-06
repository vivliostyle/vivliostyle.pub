import * as Comlink from 'comlink';

import type { CodeHighlighter } from '@v/tiptap-extensions';
import type { CodeHighlightWorker } from './code-highlight.worker';

let worker: Comlink.Remote<CodeHighlightWorker> | null = null;

function highlightWorker(): Comlink.Remote<CodeHighlightWorker> {
  worker ??= Comlink.wrap<CodeHighlightWorker>(
    new Worker(new URL('./code-highlight.worker.ts', import.meta.url), {
      type: 'module',
      name: '@v:viola:code-highlight',
    }),
  );
  return worker;
}

/**
 * Highlights in a worker, which is started once a code block is to be
 * highlighted: registering every language takes refractor long enough to
 * hold up typing and scrolling.
 */
export const workerHighlighter: CodeHighlighter = {
  highlight: (code, language) =>
    highlightWorker().highlightTokens(code, language),
  listLanguages: () => highlightWorker().listLanguages(),
};
