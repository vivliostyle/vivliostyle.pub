import { Extension } from '@tiptap/core';
import { type EditorState, Plugin, PluginKey } from '@tiptap/pm/state';

/** A range of code, at offsets from its start, and its token classes. */
export interface HighlightToken {
  from: number;
  to: number;
  class: string;
}

/**
 * Finds the tokens of code blocks as VFM does. It may run elsewhere, as in a
 * worker, so it answers asynchronously.
 */
export interface CodeHighlighter {
  /** No tokens for a language it does not know. */
  highlight(code: string, language: string): Promise<HighlightToken[]>;
  /** Language names and aliases it can highlight, sorted. */
  listLanguages(): Promise<string[]>;
}

type RefractorHighlight = typeof import('./refractor-highlight');

let loading: Promise<RefractorHighlight> | null = null;

function loadRefractorHighlight(): Promise<RefractorHighlight> {
  loading ??= import('./refractor-highlight').catch((error: unknown) => {
    loading = null;
    throw error;
  });
  return loading;
}

/**
 * Highlights in the editor's own thread, where registering every language
 * takes refractor long enough to hold up the page: it is for Node and tests.
 */
export const inProcessHighlighter: CodeHighlighter = {
  highlight: async (code, language) =>
    (await loadRefractorHighlight()).highlightTokens(code, language),
  listLanguages: async () => (await loadRefractorHighlight()).listLanguages(),
};

const highlighterKey = new PluginKey('codeHighlighter');

export interface CodeHighlightingOptions {
  highlighter: CodeHighlighter;
}

/** Gives code blocks the highlighter, in place of the in-process one. */
export const CodeHighlighting = Extension.create<CodeHighlightingOptions>({
  name: 'codeHighlighting',

  addOptions() {
    return { highlighter: inProcessHighlighter };
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: highlighterKey,
        highlighter: this.options.highlighter,
      }),
    ];
  },
});

export function codeHighlighterOf(state: EditorState): CodeHighlighter {
  return (
    (highlighterKey.get(state)?.spec.highlighter as
      | CodeHighlighter
      | undefined) ?? inProcessHighlighter
  );
}

/** Language names and aliases the editor's code blocks can be highlighted in. */
export function highlightLanguages(state: EditorState): Promise<string[]> {
  return codeHighlighterOf(state).listLanguages();
}
