export interface OfficialTheme {
  version: string;
  title: string;
  description: { en: string; ja: string };
  /** `path` is the directory of the template in the package's tarball. */
  templates: readonly { id: string; name: string; path: string }[];
  /** Path on the app's origin. */
  thumbnail: string;
}

// The script that draws the thumbnails loads this module in Node as is, so it
// must not import modules that only a bundler resolves
export const officialThemes: Readonly<Record<string, OfficialTheme>> = {
  '@vivliostyle/theme-base': {
    version: '3.1.0',
    title: 'Vivliostyle Base Theme',
    description: {
      en: 'Base theme and CSS toolkit for Vivliostyle themes',
      ja: 'Vivliostyleテーマのためのベーステーマ兼CSSツールキット',
    },
    templates: [],
    thumbnail: '/_theme-thumbnails/base.webp',
  },
  '@vivliostyle/theme-techbook': {
    version: '3.1.1',
    title: 'Techbook',
    description: {
      en: 'Theme for Japanese technical doujinshi (self-published tech books)',
      ja: '技術同人誌用のテーマ',
    },
    templates: [
      { id: 'default', name: 'Techbook sample', path: 'templates/default' },
    ],
    thumbnail: '/_theme-thumbnails/techbook.webp',
  },
  '@vivliostyle/theme-academic': {
    version: '3.1.1',
    title: 'Academic',
    description: {
      en: 'Theme for academic papers and reports',
      ja: '学術論文やレポート用のテーマ',
    },
    templates: [
      { id: 'default', name: 'Academic sample', path: 'templates/default' },
    ],
    thumbnail: '/_theme-thumbnails/academic.webp',
  },
  '@vivliostyle/theme-bunko': {
    version: '3.1.1',
    title: 'Bunko',
    description: {
      en: 'Theme for Japanese bunko paperbacks',
      ja: '文庫用のテーマ',
    },
    templates: [
      { id: 'default', name: 'Bunko sample', path: 'templates/default' },
    ],
    thumbnail: '/_theme-thumbnails/bunko.webp',
  },
  '@vivliostyle/theme-gutenberg': {
    version: '3.1.1',
    title: 'Gutenberg',
    description: {
      en: 'Book theme for latin font',
      ja: '欧文書籍用のテーマ',
    },
    templates: [
      { id: 'fang', name: 'White Fang', path: 'templates/fang' },
      {
        id: 'alice',
        name: 'Alice’s Adventures in Wonderland',
        path: 'templates/alice',
      },
      {
        id: 'sherlock',
        name: 'The Adventures of Sherlock Holmes',
        path: 'templates/sherlock',
      },
    ],
    thumbnail: '/_theme-thumbnails/gutenberg.webp',
  },
  '@vivliostyle/theme-slide': {
    version: '3.1.1',
    title: 'Slide',
    description: {
      en: 'Slide theme',
      ja: 'スライド用のテーマ',
    },
    templates: [
      { id: 'default', name: 'Slide sample', path: 'templates/default' },
    ],
    thumbnail: '/_theme-thumbnails/slide.webp',
  },
  '@vivliostyle/theme-centered-heading-line-graph': {
    version: '1.0.0',
    title: 'Centered Heading Line Graph',
    description: {
      en: 'Two-column theme for English textbooks, with centered numbered headings and many tables and line graphs',
      ja: 'A4判縦2段組の英文教科書テーマ。センタリング番号付き見出しと表・折れ線グラフを多用する',
    },
    templates: [
      {
        id: 'default',
        name: 'Centered Heading Line Graph sample',
        path: 'templates/default',
      },
    ],
    thumbnail: '/_theme-thumbnails/centered-heading-line-graph.webp',
  },
  '@vivliostyle/theme-mono-hanging-number-sidenote': {
    version: '1.0.0',
    title: 'Mono Hanging Number Sidenote',
    description: {
      en: 'Single-column theme for English university textbooks, set entirely in monospace with hanging section numbers and numbered sidenotes in the outer margin',
      ja: '1段組・全面モノスペースの英語大学教科書テーマ。ハンギング節番号と版面外側へ流す番号付き傍注が特徴',
    },
    templates: [
      {
        id: 'default',
        name: 'Mono Hanging Number Sidenote sample',
        path: 'templates/default',
      },
    ],
    thumbnail: '/_theme-thumbnails/mono-hanging-number-sidenote.webp',
  },
  '@vivliostyle/theme-vertical-numbered-heading-graph': {
    version: '1.0.0',
    title: 'Vertical Numbered Heading Graph',
    description: {
      en: 'Single-column vertical theme for academic nonfiction, with numbered section headings and horizontal graphs at the bottom of the page',
      ja: '縦組み1段の学術教養書テーマ。番号付き節見出しと版面下部の横組みグラフを組む',
    },
    templates: [
      {
        id: 'default',
        name: 'Vertical Numbered Heading Graph sample',
        path: 'templates/default',
      },
    ],
    thumbnail: '/_theme-thumbnails/vertical-numbered-heading-graph.webp',
  },
  '@vivliostyle/theme-wide-margin-speaker-indent': {
    version: '1.0.0',
    title: 'Wide Margin Speaker Indent',
    description: {
      en: 'Single-column theme with wide margins for technical doujinshi, setting interview pages with hanging indents under speaker names',
      ja: '広めの余白を取った1段組の技術同人誌テーマ。対談形式のページを話者名のぶら下げインデントで組む',
    },
    templates: [
      {
        id: 'default',
        name: 'Wide Margin Speaker Indent sample',
        path: 'templates/default',
      },
    ],
    thumbnail: '/_theme-thumbnails/wide-margin-speaker-indent.webp',
  },
};
