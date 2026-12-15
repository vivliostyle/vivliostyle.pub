import { proxy } from 'valtio';

import type { Account } from '@v/api-client';
import { DEFAULT_MEDIA_FILE_SIZE_LIMIT } from '../../libs/media';

/**
 * What the API server applies to the signed-in user's account, or the app's
 * defaults without one. Read it when it applies, not once: it changes as
 * users sign in and out.
 */
export const account = proxy({
  limits: {
    /** The largest file, in bytes, the project takes as media. */
    mediaFileSize: DEFAULT_MEDIA_FILE_SIZE_LIMIT,
  },
  /** Takes the account given, and the defaults for what it leaves out. */
  apply: (given: Account | undefined) => {
    const mediaFileSize = given?.limits.mediaFileSize;
    account.limits.mediaFileSize =
      mediaFileSize !== undefined &&
      Number.isSafeInteger(mediaFileSize) &&
      mediaFileSize >= 0
        ? mediaFileSize
        : DEFAULT_MEDIA_FILE_SIZE_LIMIT;
  },
});
