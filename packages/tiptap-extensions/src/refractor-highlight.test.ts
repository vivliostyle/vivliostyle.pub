import { stringify } from '@vivliostyle/vfm';
import { parseDocument } from 'htmlparser2';
import refractor from 'refractor';
import { describe, expect, it } from 'vitest';

import type { HighlightToken } from './code-highlighter';
import {
  flattenRefractorNodes,
  highlightTokens,
  listLanguages,
} from './refractor-highlight';

describe('flattenRefractorNodes', () => {
  it('produces spans matching refractor token classes', () => {
    const source = 'const answer = 42;';
    const spans = flattenRefractorNodes(refractor.highlight(source, 'js'));

    expect(spans.map((span) => span.text).join('')).toBe(source);
    expect(spans).toContainEqual({
      text: 'const',
      classes: ['token', 'keyword'],
    });
    expect(spans).toContainEqual({
      text: '42',
      classes: ['token', 'number'],
    });
  });

  it('merges ancestor classes of nested tokens', () => {
    const spans = flattenRefractorNodes(
      refractor.highlight(`\`a\${b}\``, 'js'),
    );
    const interpolation = spans.find((span) => span.text === 'b');

    expect(interpolation?.classes).toEqual([
      'token',
      'template-string',
      'interpolation',
    ]);
  });
});

type DomNode = ReturnType<typeof parseDocument>['children'][number];

/** The tokens of the code VFM renders, as the editor puts them on it. */
function vfmTokens(code: string, language: string): HighlightToken[] {
  const html = stringify(`\`\`\`${language}\n${code}\n\`\`\``, {
    partial: true,
  });
  const tokens: HighlightToken[] = [];
  let offset = 0;
  const walk = (nodes: readonly DomNode[], classes: string[]) => {
    for (const node of nodes) {
      if (node.type === 'text') {
        const { data } = node as unknown as { data: string };
        if (classes.length > 0) {
          tokens.push({
            from: offset,
            to: offset + data.length,
            class: classes.join(' '),
          });
        }
        offset += data.length;
        continue;
      }
      const { name, attribs, children } = node as unknown as {
        name: string;
        attribs: Record<string, string>;
        children: DomNode[];
      };
      const own =
        name === 'span' ? (attribs.class ?? '').split(/\s+/) : ([] as string[]);
      walk(children, [...new Set([...classes, ...own.filter(Boolean)])]);
    }
  };
  const codes = parseDocument(html).children.flatMap((pre) =>
    'children' in pre ? pre.children : [],
  );
  walk(
    codes.flatMap((element) => ('children' in element ? element.children : [])),
    [],
  );
  return tokens;
}

// Bits of many languages, so that most grammars find something in it.
const SAMPLE = [
  'const a = `x` + "s"; // c',
  '/** @param {number} x */ function f(x) { return x * 2; }',
  '<div class="a">{b}</div> $v = 1; #include <x>',
  '@media screen { a { color: #fff; width: calc(1px + 2em); } }',
  'SELECT * FROM t WHERE id = 1; -- q',
  'def g(self): pass # h',
].join('\n');

describe('highlighting as VFM does', () => {
  it('finds the tokens VFM renders, in every language', () => {
    expect(vfmTokens(SAMPLE, 'js')).toContainEqual({
      from: 0,
      to: 5,
      class: 'token keyword',
    });
    const differ = listLanguages().filter((language) => {
      const ours = highlightTokens(SAMPLE, language);
      return (
        JSON.stringify(ours) !== JSON.stringify(vfmTokens(SAMPLE, language))
      );
    });
    expect(differ).toEqual([]);
  });

  it('finds no tokens in a language it does not know, as VFM', () => {
    expect(highlightTokens(SAMPLE, 'no-such-language')).toEqual([]);
    expect(vfmTokens(SAMPLE, 'no-such-language')).toEqual([]);
  });
});
