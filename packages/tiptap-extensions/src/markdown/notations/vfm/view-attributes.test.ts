// @vitest-environment happy-dom

import { Editor } from '@tiptap/core';
import { Node } from '@tiptap/pm/model';
import { EditorState, type Transaction } from '@tiptap/pm/state';
import { afterEach, describe, expect, it } from 'vitest';

import { PubExtensions } from '../../../index';

const editors: Editor[] = [];

afterEach(() => {
  for (const editor of editors.splice(0)) {
    editor.destroy();
  }
});

function mount(): Editor {
  const element = document.createElement('div');
  document.body.append(element);
  const editor = new Editor({
    element,
    extensions: [PubExtensions.configure({})],
  });
  editors.push(editor);
  return editor;
}

const SELECTOR = 'h1, h2, h3, h4, h5, h6, [data-section-end], ul, ol';

/** The elements the view puts attributes on, without their content. */
function attributed(editor: Editor): string[] {
  return [...editor.view.dom.querySelectorAll(SELECTOR)].map((element) => {
    const attributes = [...element.attributes]
      .map((it) => `${it.name}="${it.value}"`)
      .sort();
    return `<${[element.localName, ...attributes].join(' ')}>`;
  });
}

function at(editor: Editor, text: string): number {
  let found = -1;
  editor.state.doc.descendants((node, pos) => {
    if (found === -1 && node.isText && node.text?.includes(text)) {
      found = pos + node.text.indexOf(text);
    }
  });
  if (found === -1) {
    throw new Error(`No text "${text}"`);
  }
  return found;
}

/** Expects what a freshly mounted view shows of the same document. */
function expectAsFresh(editor: Editor): void {
  const fresh = mount();
  fresh.view.updateState(
    EditorState.create({
      doc: Node.fromJSON(fresh.schema, editor.state.doc.toJSON()),
      plugins: fresh.state.plugins,
    }),
  );
  expect(attributed(editor)).toEqual(attributed(fresh));
}

function move(tr: Transaction, from: number, to: number): Transaction {
  const node = tr.doc.child(from);
  let pos = 0;
  for (let i = 0; i < to; i++) {
    pos += tr.doc.child(i).nodeSize;
  }
  let start = 0;
  for (let i = 0; i < from; i++) {
    start += tr.doc.child(i).nodeSize;
  }
  tr.insert(pos, node);
  return tr.delete(
    tr.mapping.map(start),
    tr.mapping.map(start) + node.nodeSize,
  );
}

describe('attributes the view puts on headings and lists', () => {
  it('are the ids, sections and classes VFM gives them', () => {
    const editor = mount();
    editor.commands.setMarkdown(
      '# A\n\n## A ##\n\n> # B #\n\n## *D* ##\n{#x}\n\n##\n\n#\n\n- [ ] task\n\n1. item',
    );
    expect(attributed(editor)).toEqual([
      '<h1 id="a">',
      '<h2 data-closing-sequence="##" id="a-1">',
      '<h1 data-closing-sequence="#" id="b">',
      '<h2 id="x">',
      '<div contenteditable="false" data-ends="D" data-hashes="##" data-section-end="2">',
      '<div contenteditable="false" data-ends="A" data-hashes="#" data-section-end="1">',
      '<ul class="contains-task-list">',
      '<ol>',
    ]);
  });

  it('are the ones a new view gives the document after each edit', () => {
    const editor = mount();
    editor.commands.setMarkdown(
      '# A\n\n本文\n\n## A\n\n> ## C\n\n##\n\n# ![alt](a.png) D\n\n- [x] 済み\n- 項目\n\n- 別',
    );
    const edits: ((tr: Transaction) => Transaction)[] = [
      (tr) => tr.insertText('X', at(editor, '本文')),
      (tr) => tr.insertText('B', at(editor, 'A') + 1),
      (tr) => tr.insert(0, editor.schema.nodes.heading.create({ level: 2 })),
      (tr) =>
        tr.insert(
          0,
          editor.schema.nodes.heading.create(
            { level: 1 },
            editor.schema.text('C'),
          ),
        ),
      (tr) => {
        const pos = at(editor, 'C') - 1;
        const heading = tr.doc.nodeAt(pos);
        return heading ? tr.insert(pos, heading) : tr;
      },
      (tr) =>
        tr.addMark(
          at(editor, 'AB'),
          at(editor, 'AB') + 2,
          editor.schema.marks.bold.create(),
        ),
      (tr) => {
        let image = -1;
        tr.doc.descendants((node, pos) => {
          if (node.type.name === 'inlineImage') {
            image = pos;
          }
        });
        return tr.setNodeAttribute(image, 'alt', 'other');
      },
      (tr) =>
        tr.setNodeAttribute(at(editor, 'AB') - 1, 'closingSequence', ' #'),
      (tr) => tr.setNodeAttribute(at(editor, '済み') - 2, 'checked', null),
      (tr) => tr.setNodeAttribute(at(editor, '別') - 2, 'checked', false),
      (tr) => tr.delete(0, tr.doc.child(0).nodeSize),
      // The view keeps what it rendered of nodes equal to the new ones.
      (tr) =>
        tr.replaceWith(
          0,
          tr.doc.content.size,
          Node.fromJSON(editor.schema, tr.doc.toJSON()).content,
        ),
      (tr) =>
        tr.insert(
          0,
          editor.schema.nodes.heading.create(
            { level: 1 },
            editor.schema.text('AB'),
          ),
        ),
    ];
    for (const edit of edits) {
      editor.view.dispatch(edit(editor.state.tr));
      expectAsFresh(editor);
    }
  });

  // The view keeps what it rendered of a node for another equal to it, so
  // the node it was rendered for may be elsewhere in the document.
  it.each([
    {
      name: 'a heading moved past one equal to it',
      given: '# A\n\n# A\n\n本文',
      edit: (tr: Transaction) => move(tr, 0, 3),
    },
    {
      name: 'headings equal to each other swapped',
      given: '# A\n\n# A',
      edit: (tr: Transaction) => move(tr, 1, 0),
    },
    {
      name: 'lines that end sections swapped',
      given: '# X\n\n#\n\n# Y\n\n#\n\n本文',
      edit: (tr: Transaction) => move(move(tr, 1, 4), 2, 1),
    },
    {
      name: 'list items with equal headings, the first taken out',
      given: '- # A\n- # A\n\n# A',
      edit: (tr: Transaction) =>
        tr.delete(1, 1 + tr.doc.child(0).child(0).nodeSize),
    },
  ])('are the ones a new view gives after $name', ({ given, edit }) => {
    const editor = mount();
    editor.commands.setMarkdown(given);
    editor.view.dispatch(edit(editor.state.tr));
    expectAsFresh(editor);
  });

  it('follow the marks at the end of a heading', () => {
    const editor = mount();
    editor.commands.setMarkdown('## *D* ##\n{#x}\n\n##\n\n本文');
    editor.view.dispatch(
      editor.state.tr.setNodeAttribute(0, 'closingSequence', ' ##'),
    );
    expectAsFresh(editor);
    editor.view.dispatch(
      editor.state.tr.removeMark(1, editor.state.doc.child(0).nodeSize - 1),
    );
    expectAsFresh(editor);
  });
});
