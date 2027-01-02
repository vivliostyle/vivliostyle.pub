import { useMemo } from 'react';
import { useSnapshot } from 'valtio';

import { HardDrive } from '@v/ui/icon';
import { m } from '../../../generated/paraglide/messages';
import { serializeFontFamily } from '../../../libs/fonts/font-css';
import { findInstalledFontFamilies } from '../../../libs/fonts/font-family-candidates';
import { pickFontSamples } from '../../../libs/fonts/samples';
import { collectUsedFontFamilies } from '../../../libs/fonts/used-families';
import { $theme } from '../../../stores/accessors';
import { CustomCssLink } from './custom-css-link';
import { useProjectFonts, useThemeFonts } from './use-project-fonts';
import { useSampleLanguage } from './use-sample-language';

/**
 * Read only: a name goes only once no `font-family` value names it, which is
 * edited in the custom CSS and the theme settings.
 */
export function InstalledFontList() {
  const { stylesheets } = useSnapshot($theme).valueOrThrow();
  const { fonts } = useProjectFonts();
  const themeFonts = useThemeFonts();
  const language = useSampleLanguage();
  const families = useMemo(
    () =>
      findInstalledFontFamilies(collectUsedFontFamilies(stylesheets), [
        ...fonts,
        ...themeFonts,
      ]),
    [stylesheets, fonts, themeFonts],
  );
  if (families.length === 0) {
    return null;
  }
  // Nothing tells what an installed font covers
  const samples = pickFontSamples(undefined, language);
  return (
    <section className="grid grid-cols-1 gap-2">
      <h3 className="text-l font-bold">{m.fonts_installed_section_title()}</h3>
      <p className="text-sm text-muted-foreground">
        {m.fonts_installed_description()}
      </p>
      <ul className="grid grid-cols-1 gap-4">
        {families.map(({ name, paths }) => (
          <li key={name.toLowerCase()} className="rounded-md border bg-card">
            <div className="flex items-center gap-2 border-b px-3 py-2">
              <HardDrive
                className="size-4 shrink-0 text-muted-foreground"
                aria-hidden
              />
              <h4 className="truncate font-medium">{name}</h4>
            </div>
            <div className="grid grid-cols-1 gap-1 px-3 py-2">
              <div
                className="text-xl leading-normal"
                style={{
                  fontFamily: `${serializeFontFamily(name)}, var(--font-sans)`,
                }}
              >
                {samples.map((sample) => (
                  <span
                    key={sample.text}
                    lang={sample.lang}
                    dir="auto"
                    className="block truncate"
                  >
                    {sample.text}
                  </span>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                {paths.map((path) => (
                  <CustomCssLink
                    key={path}
                    path={path}
                    label={m.fonts_installed_used_in({ path })}
                  />
                ))}
              </div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
