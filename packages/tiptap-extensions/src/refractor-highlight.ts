import refractor, { type RefractorNode } from 'refractor';

import type { HighlightToken } from './code-highlighter';

interface HighlightSpan {
  text: string;
  classes: string[];
}

// Nested refractor elements are flattened into spans carrying all ancestor
// classes, because ProseMirror inline decorations cannot nest.
export function flattenRefractorNodes(
  nodes: RefractorNode[],
  classes: string[] = [],
): HighlightSpan[] {
  return nodes.flatMap((node) => {
    if (node.type === 'text') {
      return [{ text: node.value, classes }];
    }
    return flattenRefractorNodes(node.children, [
      ...new Set([...classes, ...(node.properties.className ?? [])]),
    ]);
  });
}

/**
 * The tokens refractor finds in the code, with every language registered as
 * VFM registers them: some languages change the grammars of others, so one
 * registered alone highlights differently.
 */
export function highlightTokens(
  code: string,
  language: string,
): HighlightToken[] {
  if (!refractor.registered(language)) {
    return [];
  }
  const tokens: HighlightToken[] = [];
  let from = 0;
  for (const span of flattenRefractorNodes(
    refractor.highlight(code, language),
  )) {
    const to = from + span.text.length;
    if (span.classes.length > 0) {
      tokens.push({ from, to, class: span.classes.join(' ') });
    }
    from = to;
  }
  return tokens;
}

/** Language names and aliases, sorted. */
export function listLanguages(): string[] {
  return [...refractor.listLanguages()].sort();
}
