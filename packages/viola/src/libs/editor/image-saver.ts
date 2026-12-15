import { extname, join, relative } from 'pathe';

import type { ImageSaver } from '@v/tiptap-extensions';
import { generateId } from '../generate-id';
import {
  getMimeTypeByExtension,
  type OversizedMediaFile,
  partitionByMediaFileSize,
} from '../media';
import { SandboxFile } from '../sandbox/file';

/** Thrown for a file the saver turned away and has already reported. */
export class ImageRejectedError extends Error {}

export function createSandboxImageSaver({
  fileDir,
  writeFile,
  mediaFileSizeLimit,
  onOversized,
}: {
  fileDir: string;
  writeFile: (path: string, file: SandboxFile) => void;
  mediaFileSizeLimit: () => number;
  onOversized: (file: OversizedMediaFile) => void;
}): ImageSaver {
  return {
    async saveImage(file) {
      const [oversized] = partitionByMediaFileSize(
        [file],
        mediaFileSizeLimit(),
      ).oversized;
      if (oversized) {
        onOversized(oversized);
        throw new ImageRejectedError(file.name);
      }
      const ext = extname(file.name).replace(/^\./, '') || 'png';
      const id = generateId();
      const savePath = join(fileDir, 'assets', `${id}.${ext}`);
      const relSrc = relative(fileDir, savePath);
      const bytes = new Uint8Array(await file.arrayBuffer());
      const mimeType =
        file.type || getMimeTypeByExtension(ext) || 'application/octet-stream';
      writeFile(savePath, new SandboxFile(mimeType, bytes));
      return { src: relSrc };
    },
  };
}

export function createObjectUrlImageSaver(): ImageSaver {
  return {
    async saveImage(file) {
      return { src: URL.createObjectURL(file) };
    },
  };
}
