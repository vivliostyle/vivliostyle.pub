import { basename } from 'pathe';

import { m } from '../../../generated/paraglide/messages';
import type {
  ProjectFontFace,
  ProjectFontSource,
} from '../../../libs/fonts/project-fonts';
import {
  type FontProviderId,
  fontProviders,
} from '../../../stores/font-providers';

export function sourceLabel(source: ProjectFontSource<FontProviderId>) {
  switch (source.kind) {
    case 'provider':
      return (
        fontProviders.find((it) => it.id === source.providerId)?.name ??
        source.providerId
      );
    case 'provider-copy':
      return m.fonts_source_provider_copy({
        family: source.family,
        provider:
          fontProviders.find((it) => it.id === source.providerId)?.name ??
          source.providerId,
      });
    case 'asset':
      return m.fonts_source_asset({ filename: basename(source.path) });
    case 'local':
      return m.fonts_source_local({ name: source.name });
    case 'external':
      return m.fonts_source_external({ host: hostOf(source.url) });
  }
}

/** What a face is made of, by name alone; `sourceLabel` also says what kind of source it is. */
export function sourceName({
  family,
  source,
}: ProjectFontFace<FontProviderId>) {
  switch (source.kind) {
    case 'provider':
      return family;
    case 'provider-copy':
      return source.family;
    case 'asset':
      return basename(source.path);
    case 'external':
      return hostOf(source.url);
    // Shown only where it is installed, which the name alone would not tell
    case 'local':
      return sourceLabel(source);
  }
}

export function hostOf(url: string) {
  try {
    return new URL(url.startsWith('//') ? `https:${url}` : url).host || url;
  } catch {
    return url;
  }
}

export function faceLabel(descriptors: Readonly<Record<string, string>>) {
  const weight = descriptors['font-weight']?.trim().replace(/\s+/, '–');
  const style = descriptors['font-style']?.trim().split(/\s+/)[0];
  const stretch = descriptors['font-stretch']?.trim().replace(/\s+/, '–');
  return [
    m.fonts_face_weight({ weight: weight || '400' }),
    ...(style === 'italic' ? [m.fonts_face_style_italic()] : []),
    ...(style === 'oblique' ? [m.fonts_face_style_oblique()] : []),
    ...(stretch ? [m.fonts_face_stretch({ stretch })] : []),
  ].join(' · ');
}

export function categoryLabel(category: string) {
  switch (category) {
    case 'serif':
      return m.fonts_catalog_category_serif();
    case 'sans-serif':
      return m.fonts_catalog_category_sans_serif();
    case 'display':
      return m.fonts_catalog_category_display();
    case 'handwriting':
      return m.fonts_catalog_category_handwriting();
    case 'monospace':
      return m.fonts_catalog_category_monospace();
    default:
      return category;
  }
}
