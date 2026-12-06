import { buildCss2Url, type Css2Request, parseCss2Url } from './css2';

export interface FontProviderFeatures {
  /** A stylesheet can ask for ranges of variable axes. */
  variableAxes: boolean;
  /** A stylesheet can be cut down to the characters of a sample. */
  textSubset: boolean;
  /** Families come split into faces by `unicode-range`, fetched as the text needs them. */
  unicodeRangeSubsets: boolean;
}

/**
 * Where fonts come from. The project's CSS holds only the URLs of the
 * stylesheets; which provider serves one is told when the CSS is read.
 */
export interface FontProvider<Id extends string = string> {
  id: Id;
  /** A proper name, the same in every locale. */
  name: string;
  protocol: 'css2';
  /** The snapshot of the catalog on the app's origin, if the provider has one. */
  catalogUrl?: string;
  /** Every origin a browser showing the book fetches from: stylesheets and font files. */
  origins: readonly string[];
  features: FontProviderFeatures;
  buildStylesheetUrl: (request: Css2Request) => string;
  /** `undefined` for a URL the provider does not serve. */
  parseStylesheetUrl: (url: string) => Css2Request | undefined;
}

export function defineCss2Provider<const Id extends string>({
  stylesheetUrl,
  fontOrigins,
  ...rest
}: Omit<
  FontProvider<Id>,
  'protocol' | 'origins' | 'buildStylesheetUrl' | 'parseStylesheetUrl'
> & {
  /** Where the API is served, path included. */
  stylesheetUrl: string;
  fontOrigins: readonly string[];
}): FontProvider<Id> {
  return {
    ...rest,
    protocol: 'css2',
    origins: [new URL(stylesheetUrl).origin, ...fontOrigins],
    buildStylesheetUrl: (request) => buildCss2Url(stylesheetUrl, request),
    parseStylesheetUrl: (url) => parseCss2Url(url, stylesheetUrl),
  };
}

export function matchFontProvider<P extends FontProvider>(
  providers: readonly P[],
  url: string,
): { provider: P; request: Css2Request } | undefined {
  for (const provider of providers) {
    const request = provider.parseStylesheetUrl(url);
    if (request) {
      return { provider, request };
    }
  }
}
