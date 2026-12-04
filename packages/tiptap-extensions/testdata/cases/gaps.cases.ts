import { press, select, selectNode } from '../../testing/steps';
import type { CaseSuite } from '../../testing/vitest';

export const gapSuites: CaseSuite[] = [
  {
    title: 'gap cursors',
    cases: [
      {
        name: 'typing after an image',
        given: '![](a)\n\n―',
        steps: ['a'],
        expect: '![](a)\n\na‸',
      },
      {
        name: 'Enter after an image',
        given: '![](a)\n\n―',
        steps: [press('Enter'), 'a'],
        expect: '![](a)\n\na‸',
      },
      {
        name: 'from an image to the gap after it',
        given: 'p‸\n\n![](a)',
        steps: [selectNode('image'), press('ArrowRight')],
        expect: 'p\n\n![](a)\n\n―',
      },
    ],
  },
  {
    title: 'gaps before code and raw blocks',
    cases: [
      {
        name: 'typing before a code block that opens the document',
        given: '―\n\n```\nc\n```',
        steps: ['a'],
        expect: 'a‸\n\n```\nc\n```',
      },
      {
        name: 'Enter before a code block that opens the document',
        given: '―\n\n```\nc\n```',
        steps: [press('Enter'), 'a'],
        expect: 'a‸\n\n```\nc\n```',
      },
      {
        name: 'typing before a table that opens the document',
        given: '―\n\n| a |\n| - |\n| b |',
        steps: ['a'],
        expect: 'a‸\n\n| a |\n| - |\n| b |',
      },
      {
        name: 'typing before an HTML block that opens the document',
        given: '―\n\n<div>\nx\n</div>',
        steps: ['a'],
        expect: 'a‸\n\n<div>\nx\n</div>',
      },
      {
        name: 'typing before a quote that opens the document with code',
        given: '―\n\n> ```\n> c\n> ```',
        steps: ['a'],
        expect: 'a‸\n\n> ```\n> c\n> ```',
      },
      {
        name: 'typing at the start of a quote that opens with code',
        given: '> ―\n>\n> ```\n> c\n> ```',
        steps: ['a'],
        expect: '> a‸\n>\n> ```\n> c\n> ```',
      },
      {
        name: 'typing before a footnote definition that opens with a table',
        given: '―\n\n[^1]: | a |\n    | - |\n    | b |',
        steps: ['a'],
        expect: 'a‸\n\n[^1]: | a |\n    | - |\n    | b |',
      },
      {
        name: 'typing at the start of a footnote definition that opens with code',
        given: 'x‸[^1]\n\n[^1]: ```\n    c\n    ```',
        steps: [select('x[^1]\n\n[^1]: ―\n\n    ```\n    c\n    ```'), 'a'],
        expect: 'x[^1]\n\n[^1]: a‸\n\n    ```\n    c\n    ```',
      },
      {
        name: 'typing between an image and a code block',
        given: '![](a)\n\n―\n\n```\nc\n```',
        steps: ['a'],
        expect: '![](a)\n\na‸\n\n```\nc\n```',
      },
      {
        name: 'from an image to the gap before a code block',
        given: '![](a)\n\n```\nc‸\n```',
        steps: [selectNode('image'), press('ArrowRight')],
        expect: '![](a)\n\n―\n\n```\nc\n```',
      },
      {
        name: 'typing between an image and a quote that opens with code',
        given: '![](a)\n\n―\n\n> ```\n> c\n> ```',
        steps: ['a'],
        expect: '![](a)\n\na‸\n\n> ```\n> c\n> ```',
      },
      {
        name: 'typing between two code blocks',
        given: '```\nc\n```\n\n―\n\n```\nd\n```',
        steps: ['a'],
        expect: '```\nc\n```\n\na‸\n\n```\nd\n```',
      },
    ],
  },
  {
    title: 'gaps at the start of a quote',
    cases: [
      {
        name: 'typing before an image that opens a quote after text',
        given: 'p\n\n> ―\n>\n> ![](a)',
        steps: ['a'],
        expect: 'p\n\n> a‸\n>\n> ![](a)',
      },
      {
        name: 'from an image that opens a quote to the gap before it',
        given: 'p‸\n\n> ![](a)',
        steps: [selectNode('image'), press('ArrowUp')],
        expect: 'p\n\n> ―\n>\n> ![](a)',
      },
      {
        name: 'typing before a rule that opens a quote after text',
        given: 'p\n\n> ―\n>\n> ***',
        steps: ['a'],
        expect: 'p\n\n> a‸\n>\n> ***',
      },
      {
        name: 'typing before code that opens a quote after text',
        given: 'p\n\n> ―\n>\n> ```\n> c\n> ```',
        steps: ['a'],
        expect: 'p\n\n> a‸\n>\n> ```\n> c\n> ```',
      },
      {
        name: 'typing before an image that opens a footnote definition',
        given: 'p‸\n\n[^1]: ![](a)',
        steps: [selectNode('image'), press('ArrowLeft'), 'a'],
        expect: 'p\n\n[^1]: a‸\n\n    ![](a)',
      },
    ],
  },
  {
    title: 'gaps beside footnote definitions',
    cases: [
      {
        name: 'typing between two definitions',
        given: '[^1]: 注一\n\n―\n\n[^2]: 注二',
        steps: ['a'],
        expect: '[^1]: 注一\n\na‸\n\n[^2]: 注二',
      },
      {
        name: 'typing after a definition that ends the document',
        given: '本文[^1]\n\n[^1]: 注\n\n―',
        steps: ['a'],
        expect: '本文[^1]\n\n[^1]: 注\n\na‸',
      },
      {
        name: 'typing before a definition that opens the document',
        given: '―\n\n[^1]: 注',
        steps: ['a'],
        expect: 'a‸\n\n[^1]: 注',
      },
      {
        name: 'Enter between a definition and an image',
        given: '[^1]: 注\n\n―\n\n![](a)',
        steps: [press('Enter'), 'a'],
        expect: '[^1]: 注\n\na‸\n\n![](a)',
      },
      {
        name: 'from an image to the gap after the definition before it',
        given: '[^1]: 注‸\n\n![](a)',
        steps: [selectNode('image'), press('ArrowLeft'), 'a'],
        expect: '[^1]: 注\n\na‸\n\n![](a)',
      },
      {
        name: 'Backspace after a definition goes to the end of its text',
        given: '[^1]: 注\n\n―\n\n[^2]: 注二',
        steps: [press('Backspace'), 'X'],
        expect: '[^1]: 注X‸\n\n[^2]: 注二',
      },
      {
        name: 'Delete before a definition goes to the start of its text',
        given: '[^1]: 注\n\n―\n\n[^2]: 注二',
        steps: [press('Delete'), 'X'],
        expect: '[^1]: 注\n\n[^2]: X‸注二',
      },
    ],
  },
  {
    title: 'gaps beside quotes and lists',
    cases: [
      {
        name: 'typing between two quotes',
        given: '> q1\n\n―\n\n> q2',
        steps: ['a'],
        expect: '> q1\n\na‸\n\n> q2',
      },
      {
        name: 'typing before a quote that opens the document',
        given: '―\n\n> q',
        steps: ['a'],
        expect: 'a‸\n\n> q',
      },
      {
        name: 'typing before a list that opens the document',
        given: '―\n\n- l',
        steps: ['a'],
        expect: 'a‸\n\n- l',
      },
      {
        name: 'typing after a list that ends the document',
        given: '1. l\n\n―',
        steps: ['a'],
        expect: '1. l\n\na‸',
      },
      {
        name: 'typing between a list and a quote',
        given: '- l\n\n―\n\n> q',
        steps: ['a'],
        expect: '- l\n\na‸\n\n> q',
      },
      {
        name: 'typing between a quote and code',
        given: '> q\n\n―\n\n```\nc\n```',
        steps: ['a'],
        expect: '> q\n\na‸\n\n```\nc\n```',
      },
      {
        name: 'Backspace in an empty paragraph between two quotes leaves the gap',
        given: '> q1\n\nx‸\n\n> q2',
        steps: [press('Backspace'), press('Backspace')],
        expect: '> q1\n\n―\n\n> q2',
      },
      {
        name: 'Backspace in an empty paragraph between two lists leaves the gap',
        given: '- l1\n\nx‸\n\n* l2',
        steps: [press('Backspace'), press('Backspace')],
        expect: '- l1\n\n―\n\n* l2',
      },
      {
        name: 'Backspace at the start of a paragraph between two quotes keeps them apart',
        given: '> q1\n\n‸x\n\n> q2',
        steps: [press('Backspace')],
        expect: '> q1\n>\n> ‸x\n\n> q2',
      },
      {
        name: 'Delete at the end of a quote before a paragraph and a quote keeps them apart',
        given: '> q1‸\n\nx\n\n> q2',
        steps: [press('Delete')],
        expect: '> q1‸\n>\n> x\n\n> q2',
      },
      {
        name: 'Backspace at the start of a paragraph after a list joins it to the last item',
        given: '- l\n\n‸x',
        steps: [press('Backspace')],
        expect: '- l‸x',
      },
      {
        name: 'Backspace at the start of a quote that opens the document lifts its text',
        given: '> ‸q',
        steps: [press('Backspace')],
        expect: '‸q',
      },
      {
        name: 'Backspace at the start of a list that opens the document lifts its item',
        given: '- ‸l',
        steps: [press('Backspace')],
        expect: '‸l',
      },
    ],
  },
  {
    title: 'deleting from a gap',
    cases: [
      {
        name: 'Backspace after an image after a list',
        given: '- t\n\n  t\n\n![](a)\n\n―',
        steps: [press('Backspace'), press('Backspace')],
        expect: '- t\n\n  t‸',
      },
      {
        name: 'Backspace after a quote takes the image at its end, not the quote',
        given: '> a\n>\n> ![](a)\n\n―',
        steps: [press('Backspace'), press('Backspace')],
        expect: '> a‸',
      },
      {
        name: 'Backspace after a list takes the image at its end, not the list',
        given: '- a\n\n  ![](a)\n\n―',
        steps: [press('Backspace'), press('Backspace')],
        expect: '- a‸',
      },
      {
        name: 'Delete before a quote takes the image at its start, not the quote',
        given: '―\n\n> ![](a)\n>\n> a',
        steps: [press('Delete'), press('Delete')],
        expect: '> ‸a',
      },
      {
        name: 'Backspace at the start of a quote goes to the text before it',
        given: 'p\n\n> ―\n>\n> ![](a)',
        steps: [press('Backspace')],
        expect: 'p‸\n\n> ![](a)',
      },
      {
        name: 'Backspace after a code block goes to the end of its code',
        given: '```\nc\n```\n\n―\n\n![](a)',
        steps: [press('Backspace')],
        expect: '```\nc‸\n```\n\n![](a)',
      },
    ],
  },
];
