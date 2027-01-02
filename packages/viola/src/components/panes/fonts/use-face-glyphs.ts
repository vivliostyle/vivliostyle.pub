import type { CodePointRanges } from '../../../libs/fonts/file/cmap';
import { FontFileError } from '../../../libs/fonts/file/sfnt';
import { faceCodePoints } from '../../../libs/fonts/font-composition';
import type { ProjectFontFace } from '../../../libs/fonts/project-fonts';
import type { FontProviderId } from '../../../stores/font-providers';
import { useFontFiles } from './add-font-files';

export type FaceGlyphs = (
  face: ProjectFontFace<FontProviderId>,
) => CodePointRanges | undefined;

/** Tells the characters a face has; `undefined` while, or where, that is not known. */
export function useFaceGlyphs(): FaceGlyphs {
  const files = useFontFiles();
  return ({ source, descriptors }) => {
    // A provider says by the ranges of its rules what they have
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
