/// <reference lib="webworker" />

import * as Comlink from 'comlink';

import {
  highlightTokens,
  listLanguages,
} from '@v/tiptap-extensions/refractor-highlight';

const api = { highlightTokens, listLanguages };

export type CodeHighlightWorker = typeof api;

Comlink.expose(api);
