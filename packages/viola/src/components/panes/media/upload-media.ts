import { extname, join } from 'pathe';

import {
  FONT_ASSET_DIRECTORY,
  fontAssetFilename,
  isFontCollectionFilename,
} from '../../../libs/fonts/asset-path';
import { readFontFile } from '../../../libs/fonts/file/font-metadata';
import { NAME_ID, resolveName } from '../../../libs/fonts/file/names';
import { FontFileError } from '../../../libs/fonts/file/sfnt';
import { generateId } from '../../../libs/generate-id';
import {
  availableAssetPath,
  categorizeAsset,
  type OversizedMediaFile,
  partitionByMediaFileSize,
} from '../../../libs/media';
import { $limits, $sandbox } from '../../../stores/accessors';
import { rememberFontMetadata } from './font-asset';

export type UploadProblem =
  | { filename: string; reason: FontFileError['reason'] }
  | { filename: string; reason: 'unsupported' | 'unreadable' }
  | (OversizedMediaFile & { reason: 'too-large' });

/**
 * Saves images and fonts, and reports the files it did not save. A font is
 * read before it is saved, so a file that is not one never gets in.
 */
export async function uploadMediaFiles(
  files: readonly File[],
): Promise<UploadProblem[]> {
  const $$sandbox = $sandbox.valueOrThrow();
  // Chosen right before the file is saved, with no await in between, so two
  // uploads at once never take the same path
  const freePath = (path: string) => {
    // Case-insensitively, so the names stay apart on the file systems of
    // macOS and Windows once the project is exported
    const taken = new Set(
      Object.keys($$sandbox.files).map((p) => p.toLowerCase()),
    );
    return availableAssetPath(
      join($$sandbox.vivliostyleConfig.entryContext || '', path),
      (candidate) => taken.has(candidate.toLowerCase()),
    );
  };
  const { accepted, oversized } = partitionByMediaFileSize(
    files,
    $limits.mediaFileSize,
  );
  const problems: UploadProblem[] = oversized.map((file) => ({
    ...file,
    reason: 'too-large',
  }));
  for (const file of accepted) {
    if (file.type.startsWith('image/')) {
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const ext = extname(file.name).slice(1).toLowerCase() || 'bin';
        $$sandbox.saveMediaAsset(
          freePath(join('assets', `${generateId()}.${ext}`)),
          bytes,
          file.type,
        );
      } catch (error) {
        console.error(error);
        problems.push({ filename: file.name, reason: 'unreadable' });
      }
      continue;
    }
    if (isFontCollectionFilename(file.name)) {
      problems.push({ filename: file.name, reason: 'collection' });
      continue;
    }
    if (categorizeAsset(file.name) !== 'font') {
      problems.push({ filename: file.name, reason: 'unsupported' });
      continue;
    }
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const metadata = await readFontFile(bytes);
      const filename = fontAssetFilename({
        filename: file.name,
        postScriptName: resolveName(metadata.names, NAME_ID.postScriptName),
        format: metadata.format,
      });
      const saved = $$sandbox.saveMediaAsset(
        freePath(join(FONT_ASSET_DIRECTORY, filename)),
        bytes,
      );
      rememberFontMetadata(saved, metadata);
    } catch (error) {
      if (!(error instanceof FontFileError)) {
        console.error(error);
      }
      problems.push({
        filename: file.name,
        reason: error instanceof FontFileError ? error.reason : 'malformed',
      });
    }
  }
  return problems;
}
