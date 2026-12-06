import { defineCss2Provider } from '../libs/fonts/provider';

export const fontProviders = [
  defineCss2Provider({
    id: 'google',
    name: 'Google Fonts',
    stylesheetUrl: 'https://fonts.googleapis.com/css2',
    fontOrigins: ['https://fonts.gstatic.com'],
    catalogUrl: '/_font-catalogs/google.json',
    features: {
      variableAxes: true,
      textSubset: true,
      unicodeRangeSubsets: true,
    },
  }),
] as const;

export type FontProviderId = (typeof fontProviders)[number]['id'];
