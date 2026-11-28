import { createLucideIcon, type IconNode } from 'lucide-react';

export * from 'lucide-react';

// At stroke width 2 the circles of the reading close up into dots at 16px,
// which reads as emphasis dots (圏点) instead of ruby.
const rubyNode: IconNode = [
  ['path', { d: 'M12 10.5v1', key: 'bun-dot' }],
  ['path', { d: 'M4.5 13.5h15', key: 'bun-bar' }],
  ['path', { d: 'M16 14c-1.5 4.2-5 7-10.5 8.5', key: 'bun-left' }],
  ['path', { d: 'M8 14c1.5 4.2 5 7 10.5 8.5', key: 'bun-right' }],
  [
    'circle',
    { cx: '7.6', cy: '4.3', r: '3.4', strokeWidth: '1.75', key: 'kana-1' },
  ],
  [
    'circle',
    { cx: '16.4', cy: '4.3', r: '3.4', strokeWidth: '1.75', key: 'kana-2' },
  ],
];

export const RubyIcon = createLucideIcon('ruby', rubyNode);

export const RemoveRubyIcon = createLucideIcon('remove-ruby', [
  ...rubyNode,
  ['path', { d: 'M2 4.3h20', key: 'strike' }],
]);

export const FootnoteIcon = createLucideIcon('footnote', [
  ['path', { d: 'M3 5h18', key: 'line-1' }],
  ['path', { d: 'M3 10h12', key: 'line-2' }],
  ['path', { d: 'M17.5 9 19 8v4.5', key: 'mark' }],
  ['path', { d: 'M3 15h5', key: 'separator' }],
  ['path', { d: 'M3 20h14', key: 'note' }],
]);

export const FootnoteReferenceIcon = createLucideIcon('footnote-reference', [
  ['path', { d: 'M8 3H4v18h4', key: 'bracket-open' }],
  ['path', { d: 'M16 3h4v18h-4', key: 'bracket-close' }],
  ['path', { d: 'm7.5 14.5 4.5-5 4.5 5', key: 'caret' }],
]);

export const CodeBlockIcon = createLucideIcon('code-block', [
  ['path', { d: 'm6.5 2.5-3.5 3.5 3.5 3.5', key: 'angle-open' }],
  ['path', { d: 'm10.5 2.5 3.5 3.5-3.5 3.5', key: 'angle-close' }],
  [
    'path',
    {
      d: 'M17 5h2a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-6',
      key: 'frame',
    },
  ],
]);

export const AttributesIcon = createLucideIcon('attributes', [
  [
    'path',
    {
      d: 'M7 3H6a2 2 0 0 0-2 2v5a2 2 0 0 1-2 2 2 2 0 0 1 2 2v5a2 2 0 0 0 2 2h1',
      key: 'brace-open',
    },
  ],
  [
    'path',
    {
      d: 'M17 21h1a2 2 0 0 0 2-2v-5a2 2 0 0 1 2-2 2 2 0 0 1-2-2V5a2 2 0 0 0-2-2h-1',
      key: 'brace-close',
    },
  ],
  ['path', { d: 'M11 6.5 9.5 17.5', key: 'hash-1' }],
  ['path', { d: 'M15.5 6.5 14 17.5', key: 'hash-2' }],
  ['path', { d: 'M8 10h9', key: 'hash-3' }],
  ['path', { d: 'M7 14h9', key: 'hash-4' }],
]);
