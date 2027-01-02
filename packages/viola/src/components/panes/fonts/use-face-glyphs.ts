import { useMemo } from 'react';
import { useSnapshot } from 'valtio';

import type { CodePointRanges } from '../../../libs/fonts/file/cmap';
import { FontFileError } from '../../../libs/fonts/file/sfnt';
import { faceCodePoints } from '../../../libs/fonts/font-composition';
import { fontFamilyKey } from '../../../libs/fonts/font-family-value';
import type { ProjectFontFace } from '../../../libs/fonts/project-fonts';
import { readStylesheetCoverage } from '../../../libs/fonts/stylesheet-coverage';
import type { FontProviderId } from '../../../stores/font-providers';
import { projectFontStyles } from '../../../stores/project-fonts';
import { useFontFiles } from './add-font-files';

export type FaceGlyphs = (
  face: ProjectFontFace<FontProviderId>,
) => CodePointRanges | undefined;

/** Tells the characters a face has; `undefined` while, or where, that is not known. */
export function useFaceGlyphs(): FaceGlyphs {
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

  return ({ family, source, descriptors }) => {
    // A provider says by the ranges of its rules what they have
    if (source.kind === 'provider') {
      return coverageOf(source.url, family);
    }
    if (source.kind === 'provider-copy') {
      return descriptors['unicode-range'] === undefined
        ? undefined
        : faceCodePoints(descriptors);
    }
    if (source.kind !== 'asset') {
      return;
    }
    const metadata = files.find((it) => it.path === source.path)?.loaded
      ?.metadata;
    return metadata && !(metadata instanceof FontFileError)
      ? metadata.codePoints
      : undefined;
  };
}
