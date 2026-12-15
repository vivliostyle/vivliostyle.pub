import { isSafeDeclarationValue } from '../../../libs/css/scanner';
import { isValidDescriptorValue } from '../../../libs/fonts/face-descriptors';

const FONT_FACE_DESCRIPTORS: Record<string, string> = {
  'font-style': 'style',
  'font-weight': 'weight',
  'font-stretch': 'stretch',
  'font-display': 'display',
  'unicode-range': 'unicodeRange',
  'font-feature-settings': 'featureSettings',
  'font-variation-settings': 'variationSettings',
  'ascent-override': 'ascentOverride',
  'descent-override': 'descentOverride',
  'line-gap-override': 'lineGapOverride',
  'size-adjust': 'sizeAdjust',
};

/**
 * Whether the browser reads `value` for the descriptor `name`: a `FontFace`
 * given a value it cannot parse fails at once. `undefined` for a descriptor
 * this browser has no `FontFace` attribute of, which may still be one a
 * typesetter reads.
 */
function browserAccepts(name: string, value: string): boolean | undefined {
  const attribute = FONT_FACE_DESCRIPTORS[name];
  if (!attribute || !(attribute in FontFace.prototype)) {
    return;
  }
  const face = new FontFace('_', 'url(data:,)', {
    [attribute]: value,
  } as FontFaceDescriptors);
  // The parse error also rejects `loaded`, which would surface as an
  // unhandled rejection on every check
  face.loaded.catch(() => {});
  return face.status !== 'error';
}

export function isAcceptableDescriptorValue(
  name: string,
  value: string,
): boolean {
  if (value.trim() === '' || !isSafeDeclarationValue(value)) {
    return false;
  }
  return (
    isValidDescriptorValue(name, value) ?? browserAccepts(name, value) ?? true
  );
}
