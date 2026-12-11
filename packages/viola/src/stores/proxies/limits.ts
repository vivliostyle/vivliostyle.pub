import { proxy } from 'valtio';

import { DEFAULT_MEDIA_FILE_SIZE_LIMIT } from '../../libs/media';

/**
 * Limits that depend on where the app runs. Read them when they apply, not
 * once: the API server the app is connected to can change them at any time.
 */
export const limits = proxy({
  /** The largest file, in bytes, the project takes as media. */
  mediaFileSize: DEFAULT_MEDIA_FILE_SIZE_LIMIT,
  /** Takes the limits given, and the defaults for those left out. */
  apply: (given: { mediaFileSize?: number | undefined }) => {
    const { mediaFileSize } = given;
    limits.mediaFileSize =
      mediaFileSize !== undefined &&
      Number.isSafeInteger(mediaFileSize) &&
      mediaFileSize >= 0
        ? mediaFileSize
        : DEFAULT_MEDIA_FILE_SIZE_LIMIT;
  },
});
