import { basename } from 'pathe';

import { m } from '../../../generated/paraglide/messages';
import type { ProjectFontSource } from '../../../libs/fonts/project-fonts';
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
    style === 'italic'
      ? m.fonts_face_style_italic()
      : style === 'oblique'
        ? m.fonts_face_style_oblique()
        : m.fonts_face_style_normal(),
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
