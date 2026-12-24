import { appOrigin } from '../libs/origins';

export const officialTemplates = {
  blank: {
    title: 'Blank Book Template',
    description: 'A minimal template to start from scratch.',
    source: `${appOrigin()}/_templates/minimal.tar.gz`,
  },
  basic: {
    title: 'Basic Book Template (English)',
    description:
      'A simple template with common sections for a book, written in English.',
    source: `${appOrigin()}/_templates/basic.tar.gz`,
  },
  'basic-ja': {
    title: 'Basic Book Template (Japanese)',
    description:
      'A simple template with common sections for a book, written in Japanese.',
    source: `${appOrigin()}/_templates/basic-ja.tar.gz`,
    language: 'ja',
  },
} as const;

export type OfficialTemplateId = keyof typeof officialTemplates;

export { officialThemes } from './official-themes';
