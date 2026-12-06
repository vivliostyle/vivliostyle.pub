import { press } from '../../testing/steps';
import type { CaseSuite } from '../../testing/vitest';

const tab = press('Tab');
const shiftTab = press('Shift-Tab');

export const structureSuites: CaseSuite[] = [
  {
    title: 'Tab on headings',
    cases: [
      {
        name: 'Tab makes a heading a level deeper',
        given: '## A‸',
        steps: [tab],
        expect: '### A‸',
      },
      {
        name: 'Shift-Tab makes a heading a level higher',
        given: '### A‸',
        steps: [shiftTab],
        expect: '## A‸',
      },
      {
        name: 'Tab on an h6 does nothing and keeps focus',
        given: '###### A‸',
        steps: [tab],
        expect: '###### A‸',
        focused: true,
      },
      {
        name: 'Shift-Tab on an h1 does nothing and keeps focus',
        given: '# A‸',
        steps: [shiftTab],
        expect: '# A‸',
        focused: true,
      },
      {
        name: 'the heading keeps its attributes',
        given: '## A‸ {#id .cls}',
        steps: [tab],
        expect: '### A‸ {#id .cls}',
      },
      {
        name: 'the heading keeps its attributes on the next line',
        given: '## A‸\n{.cls}\n\nb',
        steps: [shiftTab],
        expect: '# A‸\n{.cls}\n\nb',
      },
      {
        name: 'a setext heading deeper than h2 is written in ATX',
        given: 'A‸\n---',
        steps: [tab],
        expect: '### A‸',
      },
      {
        name: 'a heading that opens no section still opens none',
        given: '## A‸ ##',
        steps: [tab],
        expect: '### A‸ ###',
      },
      {
        name: 'a heading that opens a section still opens one',
        given: '## A‸ #',
        steps: [shiftTab],
        expect: '# A‸',
      },
      {
        name: 'the line that ends its section goes along',
        given: '# T\n\n## A‸\n\ntext\n\n##\n\nafter',
        steps: [tab],
        expect: '# T\n\n### A‸\n\ntext\n\n###\n\nafter',
      },
      {
        name: 'every selected heading',
        given: '## ‸A\n\n### B‸',
        steps: [tab],
        expect: '### ‸A\n\n#### B‸',
      },
      {
        name: 'none of the selected headings when one cannot go deeper',
        given: '## ‸A\n\n###### B‸',
        steps: [tab],
        expect: '## ‸A\n\n###### B‸',
        focused: true,
      },
      {
        name: 'a heading after a list stays out of it',
        given: '- a\n\n## B‸',
        steps: [tab],
        expect: '- a\n\n### B‸',
      },
      {
        name: 'a heading in a list item',
        given: '- a\n\n  ## B‸',
        steps: [shiftTab],
        expect: '- a\n\n  # B‸',
      },
    ],
  },
  {
    title: 'Tab on other blocks',
    cases: [
      {
        name: 'Tab puts a paragraph in the last item of the list before it',
        given: '- a\n- b\n\nc‸',
        steps: [tab],
        expect: '- a\n- b\n\n  c‸',
      },
      {
        name: 'after the list in that item',
        given: '- a\n  - b\n\nc‸',
        steps: [tab],
        expect: '- a\n  - b\n\n  c‸',
      },
      {
        name: 'Tab puts a paragraph in the quote before it',
        given: '> a\n\nb‸',
        steps: [tab],
        expect: '> a\n>\n> b‸',
      },
      {
        name: 'Tab puts the selected blocks in together',
        given: '> a\n\n‸b\n\nc‸',
        steps: [tab],
        expect: '> a\n>\n> ‸b\n>\n> c‸',
      },
      {
        name: 'Tab puts a code block in with the paragraph before it',
        given: '- a\n\n‸b\n\n```\nx‸\n```',
        steps: [tab],
        expect: '- a\n\n  ‸b\n\n  ```\n  x‸\n  ```',
      },
      {
        name: 'Tab with no list or quote before does nothing and keeps focus',
        given: 'a\n\nb‸',
        steps: [tab],
        expect: 'a\n\nb‸',
        focused: true,
      },
      {
        name: 'Tab in the first block does nothing and keeps focus',
        given: 'a‸\n\n- b',
        steps: [tab],
        expect: 'a‸\n\n- b',
        focused: true,
      },
      {
        name: 'Tab in a block of a list item puts it in a list before it there',
        given: '- a\n  - b\n\n  c‸',
        steps: [tab],
        expect: '- a\n  - b\n\n    c‸',
      },
      {
        name: 'Tab in a block of a list item with nothing to go in does nothing',
        given: '- a\n- b\n\n  c‸',
        steps: [tab],
        expect: '- a\n- b\n\n  c‸',
        focused: true,
      },
      {
        name: 'Shift-Tab takes a block out of a list item',
        given: '- a\n\n  b‸',
        steps: [shiftTab],
        expect: '- a\n\nb‸',
      },
      {
        name: 'Shift-Tab takes a block out of a list item before others',
        given: '- a\n\n  b‸\n- c',
        steps: [shiftTab],
        expect: '- a\n\nb‸\n\n- c',
      },
      {
        name: 'Shift-Tab takes a block out of a nested list item into its parent',
        given: '- a\n  - b\n\n    c‸',
        steps: [shiftTab],
        expect: '- a\n  - b\n\n  c‸',
      },
      {
        name: 'Shift-Tab takes a block out of a quote',
        given: '> a\n>\n> b‸',
        steps: [shiftTab],
        expect: '> a\n\nb‸',
      },
      {
        name: 'Shift-Tab takes a block out of the middle of a quote',
        given: '> a\n>\n> b‸\n>\n> c',
        steps: [shiftTab],
        expect: '> a\n\nb‸\n\n> c',
      },
      {
        name: 'Shift-Tab out of nothing does nothing and keeps focus',
        given: 'a\n\nb‸',
        steps: [shiftTab],
        expect: 'a\n\nb‸',
        focused: true,
      },
      {
        name: 'Tab and Shift-Tab undo each other',
        given: '- a\n\nb‸',
        steps: [tab, shiftTab],
        expect: '- a\n\nb‸',
      },
    ],
  },
  {
    title: 'Tab on list items',
    cases: [
      {
        name: 'Tab nests an item in the one before',
        given: '- a\n- b‸',
        steps: [tab],
        expect: '- a\n  - b‸',
      },
      {
        name: 'Shift-Tab takes a nested item out',
        given: '- a\n  - b‸',
        steps: [shiftTab],
        expect: '- a\n- b‸',
      },
      {
        name: 'Tab on the first item does nothing and keeps focus',
        given: '- a‸\n- b',
        steps: [tab],
        expect: '- a‸\n- b',
        focused: true,
      },
      {
        name: 'Tab on a task',
        given: '- [ ] a\n- [x] b‸',
        steps: [tab],
        expect: '- [ ] a\n  - [x] b‸',
      },
      {
        name: 'Tab on an item in a quote',
        given: '> - a\n> - b‸',
        steps: [tab],
        expect: '> - a\n>   - b‸',
      },
    ],
  },
];
