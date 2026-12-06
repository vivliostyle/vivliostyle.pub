import { isFontCollectionFilename } from '../../../libs/fonts/asset-path';
import { NAME_ID, resolveName } from '../../../libs/fonts/file/names';
import { readFontFile } from '../../../libs/fonts/file/read-font-file';
import { FontFileError } from '../../../libs/fonts/file/sfnt';
import { categorizeAsset } from '../../../libs/media';
import { $sandbox } from '../../../stores/accessors';

export type UploadProblem =
  | { filename: string; reason: FontFileError['reason'] }
  | { filename: string; reason: 'unsupported' };

/**
 * Saves images and fonts, and reports the files it did not save. A font is
 * read before it is saved, so a file that is not one never gets in.
 */
export async function uploadMediaFiles(
  files: readonly File[],
): Promise<UploadProblem[]> {
  const $$sandbox = $sandbox.valueOrThrow();
  const problems: UploadProblem[] = [];
  for (const file of files) {
    if (file.type.startsWith('image/')) {
      await $$sandbox.saveMediaAsset(file);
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
    const bytes = new Uint8Array(await file.arrayBuffer());
    try {
      const metadata = await readFontFile(bytes);
      $$sandbox.saveFontAsset(bytes, {
        filename: file.name,
        postScriptName: resolveName(metadata.names, NAME_ID.postScriptName),
        format: metadata.format,
      });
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
