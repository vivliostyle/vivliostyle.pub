import { useMemo } from 'react';
import { useSnapshot } from 'valtio';

import type { CodePointRanges } from '../../../libs/fonts/file/cmap';
import { FontFileError } from '../../../libs/fonts/file/sfnt';
import { fontFamilyKey } from '../../../libs/fonts/font-family-value';
import type { ProjectFontFace } from '../../../libs/fonts/project-fonts';
import { readStylesheetCoverage } from '../../../libs/fonts/stylesheet-coverage';
import {
  intersectRanges,
  parseUnicodeRange,
} from '../../../libs/fonts/unicode-range';
import type { FontProviderId } from '../../../stores/font-providers';
import { projectFontStyles } from '../../../stores/project-fonts';
import { useFontFiles } from './add-font-files';

/**
 * Tells the characters a face of the project has, or `undefined` while, or
 * when, nothing tells them.
 */
export function useFaceCodePoints() {
  const { fetched } = useSnapshot(projectFontStyles);
  const files = useFontFiles();
  const coverageOf = useMemo(() => {
    const read = new Map<string, Map<string, CodePointRanges>>();
    return (url: string, family: string) => {
      const css = fetched[url];
      if (css === undefined) {
        return;
      }
      let coverage = read.get(url);
      if (!coverage) {
        coverage = readStylesheetCoverage(css);
        read.set(url, coverage);
      }
      return coverage.get(fontFamilyKey(family));
    };
  }, [fetched]);

  return ({
    family,
    source,
    descriptors,
  }: ProjectFontFace<FontProviderId>): CodePointRanges | undefined => {
    if (source.kind === 'provider') {
      return coverageOf(source.url, family);
    }
    const written = descriptors['unicode-range'];
    const range =
      written === undefined ? undefined : parseUnicodeRange(written);
    if (source.kind !== 'asset') {
      return range;
    }
    const metadata = files.find((it) => it.path === source.path)?.loaded
      ?.metadata;
    if (!metadata || metadata instanceof FontFileError) {
      return range;
    }
    return range
      ? intersectRanges(metadata.codePoints, range)
      : metadata.codePoints;
  };
}
