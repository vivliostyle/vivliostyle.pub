/// <reference types="vite/client" />

import type { Axis } from '../../testing/complexity';
import allNotations from './all-notations.md?raw';

/** The paragraph an operation edits at its end, alone in the document. */
export const EDIT_POINT = 'ここで編集する段落。';

const chapterStart = allNotations.indexOf('\n# ') + 1;
const head = allNotations.slice(0, chapterStart);
const chapters = allNotations.slice(chapterStart);

// Ids, footnote labels and link labels are made unique to each copy, since
// a repeated one means something else: a second definition of a label is
// ignored, and a second id is not one.
function chaptersCopy(index: number): string {
  if (index === 0) {
    return chapters;
  }
  const suffix = `-${index}`;
  return chapters
    .replace(/\{#([\w-]+)/g, `{#$1${suffix}`)
    .replace(/\b(id="|href="#)([\w-]+)"/g, `$1$2${suffix}"`)
    .replace(/\[\^(\w+)\]/g, `[^$1${suffix}]`)
    .replace(/\[vivliostyle\]/g, `[vivliostyle${suffix}]`);
}

/**
 * A document with every notation the editor has, its chapters repeated
 * `copies` times, and the paragraph to edit in the middle.
 */
export function allNotationsDocument(copies: number): string {
  const parts = Array.from({ length: copies }, (_, index) =>
    chaptersCopy(index),
  );
  parts.splice(Math.floor(copies / 2), 0, `${EDIT_POINT}\n`);
  return head + parts.join('\n');
}

/**
 * A document of a fixed number of blocks, `headings` of them headings and
 * the rest paragraphs of about the same length, with the paragraph to edit
 * in the middle.
 */
export function headingsDocument(headings: number, blocks = 256): string {
  const every = blocks / headings;
  const lines = Array.from({ length: blocks }, (_, index) =>
    index % every === 0 ? `## 見出し ${index}` : `段落 ${index} の本文。`,
  );
  lines.splice(blocks / 2, 0, EDIT_POINT);
  return `${lines.join('\n\n')}\n`;
}

/** One unit of content pasted, with block and inline notations. */
export const PASTE_UNIT = `## 貼り付けた節

段落の中に *強調*、**強い強調**、\`コード\`、[リンク](https://vivliostyle.org)、{漢字|かんじ}、$E = mc^2$ と脚注^[脚注の *内容*]があります。

- 箇条書き
- 二つ目
`;

export const documentLength: Axis = {
  name: 'the length of the document',
  subject: (scale) => ({ markdown: allNotationsDocument(scale), edit: 1 }),
};

export const editSize: Axis = {
  name: 'the size of the edit',
  subject: (scale) => ({ markdown: allNotationsDocument(1), edit: scale }),
};

export const headingCount: Axis = {
  name: 'the number of headings',
  subject: (scale) => ({ markdown: headingsDocument(4 * scale), edit: 1 }),
};
