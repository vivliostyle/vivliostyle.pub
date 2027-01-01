import { getLocale } from '../../../generated/paraglide/runtime';
import {
  fontFamilyOfMetadata,
  localizedFontFamilyOfMetadata,
} from '../../../libs/fonts/face-from-metadata';
import type { FontMetadata } from '../../../libs/fonts/file/metadata';

/**
 * The family of a font file. The name CSS uses comes first, as the font list
 * and `font-family` values show the font by it once it is added.
 */
export function FontFileFamilyName({
  metadata,
  fallback,
}: {
  metadata: Pick<FontMetadata, 'names'> | undefined;
  fallback: string;
}) {
  const family = metadata && fontFamilyOfMetadata(metadata);
  const localized =
    metadata && localizedFontFamilyOfMetadata(metadata, [getLocale()]);
  return (
    <>
      {family ?? fallback}{' '}
      {localized && (
        <span className="ms-1 text-xs font-normal text-muted-foreground">
          {localized}
        </span>
      )}
    </>
  );
}
