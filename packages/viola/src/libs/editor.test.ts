import { Editor, type JSONContent } from '@tiptap/core';
import { afterEach, describe, expect, it } from 'vitest';

import { PubExtensions } from '@v/tiptap-extensions';
import { getEditorSummary } from './editor';

let editor: Editor | undefined;

afterEach(() => {
  editor?.destroy();
  editor = undefined;
});

function createEditor(content: string | JSONContent[]): Editor {
  editor = new Editor({
    element: null,
    extensions: [PubExtensions.configure({})],
    content: { type: 'doc', content: [{ type: 'paragraph' }] },
  });
  if (typeof content === 'string') {
    editor.commands.setMarkdown(content, { emitUpdate: false });
  } else {
    editor.commands.setContent({ type: 'doc', content });
  }
  return editor;
}

const paragraph = (text?: string): JSONContent => ({
  type: 'paragraph',
  content: text ? [{ type: 'text', text }] : [],
});

// What the summary was before it stopped reading at its line.
function summaryOfWholeText(editor: Editor): string {
  return (
    editor
      .getText({ blockSeparator: '\n' })
      .split('\n')
      .find((s) => s.trim())
      ?.trim() || ''
  );
}

describe('getEditorSummary', () => {
  it.each([
    ['an empty document', '', ''],
    ['a document of blank lines', '\n\n\n', ''],
    ['the first paragraph', 'First line\n\nSecond line\n', 'First line'],
    ['a heading', '#  Title  \n\nBody\n', 'Title'],
    [
      'the first block after empty ones',
      [
        paragraph(),
        paragraph('  '),
        {
          type: 'blockquote',
          content: [paragraph(), paragraph('After empty'), paragraph('Next')],
        },
      ],
      'After empty',
    ],
    ['the line before a hard break', 'One\\\nTwo\n', 'One'],
    [
      'the first line of a list',
      '- \n- item one\n  - nested\n- item two\n',
      'item one',
    ],
    ['the first line of a quote', '> > quoted\n> more\n', 'quoted'],
    [
      'the first line of a code block that is not blank',
      '```\n\n  code  \nmore\n```\n',
      'code',
    ],
    ['text after an image', '![alt](image.png)\n\nText\n', 'Text'],
    ['inline math', '$x^2$ and text\n', '$x^2$ and text'],
    ['a thematic break followed by text', '***\n\nText\n', 'Text'],
  ] satisfies [
    string,
    string | JSONContent[],
    string,
  ][])('reads %s', (_, content, expected) => {
    const editor = createEditor(content);
    expect(getEditorSummary(editor)).toBe(expected);
    expect(getEditorSummary(editor)).toBe(summaryOfWholeText(editor));
  });
});
