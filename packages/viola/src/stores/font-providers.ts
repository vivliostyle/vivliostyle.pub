import { m } from '../generated/paraglide/messages';
import { defineCss2Provider, type FontProvider } from '../libs/fonts/provider';

export const fontProviders: readonly FontProvider[] = [
  defineCss2Provider({
    id: 'google',
    name: 'Google Fonts',
    stylesheetOrigin: 'https://fonts.googleapis.com',
    fontOrigins: ['https://fonts.gstatic.com'],
    catalogUrl: '/_font-catalogs/google.json',
    features: {
      variableAxes: true,
      textSubset: true,
      unicodeRangeSubsets: true,
    },
    privacyNote: () => m.font_provider_google_privacy_note(),
  }),
];
