import { scanCssImports } from '../css/imports';
import type { Css2Family, Css2Request } from './css2';
import {
  addStylesheetImport,
  removeStylesheetImport,
  scanFontCss,
  setStylesheetImportUrl,
} from './font-css';
import { fontFamilyKey } from './font-family-value';
import type { ProjectFontStylesheet } from './project-fonts';
import type { FontProvider } from './provider';

const sameFamily = (a: string, b: string) =>
  fontFamilyKey(a.trim()) === fontFamilyKey(b.trim());

interface ProviderImport {
  start: number;
  request: Css2Request;
}

/**
 * The `@import`s of `provider` that a family can be added to: those CSS
 * applies, with no conditions, that ask for whole faces rather than the
 * characters of a text.
 */
function mergeableImports(
  css: string,
  provider: FontProvider,
): ProviderImport[] {
  const effective = new Set(
    scanFontCss(css)
      .imports.filter((it) => it.effective)
      .map((it) => it.start),
  );
  return scanCssImports(css).flatMap((rule) => {
    const conditions = css.slice(rule.targetEnd, rule.end).replace(/;$/, '');
    const request = provider.parseStylesheetUrl(rule.specifier);
    return effective.has(rule.start) &&
      conditions.trim() === '' &&
      request &&
      !request.text
      ? [{ start: rule.start, request }]
      : [];
  });
}

/**
 * Makes the stylesheet ask `provider` for `family` exactly as given: in the
 * `@import` of the provider that already asks for the family, or else in its
 * first, so that the provider's families come in one `@import`. Any other of
 * its `@import`s that asks for the family stops asking for it.
 */
export function setProviderFamily(
  css: string,
  family: Css2Family,
  provider: FontProvider,
): string {
  const imports = mergeableImports(css, provider);
  const has = ({ request }: ProviderImport) =>
    request.families.some((it) => sameFamily(it.family, family.family));
  const target = imports.find(has) ?? imports[0];
  if (!target) {
    return addStylesheetImport(
      css,
      provider.buildStylesheetUrl({ families: [family] }),
    );
  }

  let out = css;
  // Back to front, so that the offsets of the others stay valid
  for (const it of imports.toSorted((a, b) => b.start - a.start)) {
    if (it === target) {
      const families = has(it)
        ? it.request.families.map((entry) =>
            sameFamily(entry.family, family.family) ? family : entry,
          )
        : [...it.request.families, family];
      out = setStylesheetImportUrl(
        out,
        it.start,
        provider.buildStylesheetUrl({ ...it.request, families }),
      );
    } else if (has(it)) {
      const families = it.request.families.filter(
        (entry) => !sameFamily(entry.family, family.family),
      );
      out =
        families.length > 0
          ? setStylesheetImportUrl(
              out,
              it.start,
              provider.buildStylesheetUrl({ ...it.request, families }),
            )
          : removeStylesheetImport(out, it.start);
    }
  }
  return out;
}

/**
 * What the project's stylesheets ask `providerId` of `family`, from the
 * stylesheet at `preferredPath` if it asks for any of it.
 */
export function findProviderFamily<ProviderId extends string>(
  stylesheets: readonly ProjectFontStylesheet<ProviderId>[],
  providerId: ProviderId,
  family: string,
  preferredPath: string,
): Css2Family | undefined {
  const found = stylesheets
    .filter((it) => it.effective && it.provider?.id === providerId)
    .toSorted(
      (a, b) =>
        Number(b.rule.path === preferredPath) -
        Number(a.rule.path === preferredPath),
    )
    .flatMap((it) => it.provider?.request.families ?? [])
    .find((it) => sameFamily(it.family, family));
  return found;
}
