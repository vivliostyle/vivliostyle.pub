import { press } from '../../testing/steps';
import type { CaseSuite } from '../../testing/vitest';

export const keySuites: CaseSuite[] = [
  {
    title: 'keys in a code block',
    cases: [
      {
        name: 'Shift-Enter puts in a newline',
        given: '```\na‸b\n```',
        steps: [press('Shift-Enter')],
        expect: '```\na\n‸b\n```',
      },
      {
        name: 'Shift-Enter at the end of the code',
        given: '```\nab‸\n```\n\np',
        steps: [press('Shift-Enter'), 'c'],
        expect: '```\nab\nc‸\n```\n\np',
      },
      {
        name: 'Mod-Enter leaves the code block',
        given: '```\nab‸\n```',
        steps: [press('Mod-Enter'), 'c'],
        expect: '```\nab\n```\n\nc‸',
      },
      {
        name: 'Mod-a selects the code',
        given: 'p\n\n```\na\nb‸c\n```\n\nq',
        steps: [press('Mod-a')],
        expect: 'p\n\n```\n‸a\nbc‸\n```\n\nq',
      },
      {
        name: 'Mod-a again selects the document',
        given: 'p\n\n```\na\nb‸c\n```\n\nq',
        steps: [press('Mod-a'), press('Mod-a'), 'x'],
        expect: 'x‸',
      },
      {
        name: 'Mod-a selects the document once the code is selected',
        given: 'p\n\n```\n‸a\nbc‸\n```\n\nq',
        steps: [press('Mod-a'), 'x'],
        expect: 'x‸',
      },
      {
        name: 'Mod-a in an empty code block selects the document',
        given: 'p\n\n```\n‸\n```',
        steps: [press('Mod-a'), 'x'],
        expect: 'x‸',
      },
      {
        name: 'Mod-a selects the document from a selection beyond the code',
        given: 'p‸\n\n```\na‸\n```\n\nq',
        steps: [press('Mod-a'), 'x'],
        expect: 'x‸',
      },
    ],
  },
  {
    title: 'line keys on macOS',
    cases: [
      {
        name: 'Ctrl-a goes to the start of the line in code',
        given: '```\nab\nc‸d\nef\n```',
        steps: [press('Ctrl-a')],
        expect: '```\nab\n‸cd\nef\n```',
        platform: 'mac',
      },
      {
        name: 'Ctrl-e goes to the end of the line in code',
        given: '```\nab\nc‸d\nef\n```',
        steps: [press('Ctrl-e')],
        expect: '```\nab\ncd‸\nef\n```',
        platform: 'mac',
      },
      {
        name: 'Ctrl-a on the first line of code',
        given: '```\na‸b\ncd\n```',
        steps: [press('Ctrl-a')],
        expect: '```\n‸ab\ncd\n```',
        platform: 'mac',
      },
      {
        name: 'Ctrl-e on the last line of code',
        given: '```\nab\nc‸d\n```',
        steps: [press('Ctrl-e')],
        expect: '```\nab\ncd‸\n```',
        platform: 'mac',
      },
      {
        name: 'Ctrl-a at the start of a line stays there',
        given: '```\nab\n‸cd\n```',
        steps: [press('Ctrl-a')],
        expect: '```\nab\n‸cd\n```',
        platform: 'mac',
      },
      {
        name: 'Ctrl-e at the end of a line stays there',
        given: '```\nab‸\ncd\n```',
        steps: [press('Ctrl-e')],
        expect: '```\nab‸\ncd\n```',
        platform: 'mac',
      },
      {
        name: 'Ctrl-a goes from the start of a selection',
        given: '```\na\nb‸c\nd‸e\n```',
        steps: [press('Ctrl-a')],
        expect: '```\na\n‸bc\nde\n```',
        platform: 'mac',
      },
      {
        name: 'Ctrl-e goes from the end of a selection',
        given: '```\na\nb‸c\nd‸e\n```',
        steps: [press('Ctrl-e')],
        expect: '```\na\nbc\nde‸\n```',
        platform: 'mac',
      },
      {
        name: 'Ctrl-a goes to the start of the line after a hard break',
        given: 'ab\\\nc‸d',
        steps: [press('Ctrl-a')],
        expect: 'ab\\\n‸cd',
        platform: 'mac',
      },
      {
        name: 'Ctrl-e goes to the end of the line before a hard break',
        given: 'a‸b\\\ncd',
        steps: [press('Ctrl-e')],
        expect: 'ab‸\\\ncd',
        platform: 'mac',
      },
      {
        name: 'Ctrl-a and Ctrl-e in a paragraph without a hard break',
        given: 'a‸b',
        steps: [press('Ctrl-a'), 'x', press('Ctrl-e'), 'y'],
        expect: 'xaby‸',
        platform: 'mac',
      },
      {
        name: 'Ctrl-a past emphasis after a hard break',
        given: 'ab\\\n*c*d‸e',
        steps: [press('Ctrl-a')],
        expect: 'ab\\\n‸*c*de',
        platform: 'mac',
      },
      {
        name: 'Ctrl-a selects the code on Windows and Linux',
        given: '```\nab\nc‸d\n```',
        steps: [press('Ctrl-a')],
        expect: '```\n‸ab\ncd‸\n```',
        platform: 'pc',
      },
    ],
  },
];
