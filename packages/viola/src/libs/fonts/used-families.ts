import { type CssBlock, CssScanner } from '../css/scanner';
import { fontFamilyKey, parseFontFamilyValue } from './font-family-value';

export interface UsedFontFamily {
  /** As first written; CSS matches family names case-insensitively. */
  name: string;
  /** The project paths of the stylesheets that name the family. */
  paths: string[];
}

// Theme settings write a `font-family` as a custom property named after it,
// as the settings tell which variables take one
const takesFontFamily = (property: string) =>
  /(^|-)font-family(-|$)/i.test(property);

function* fontFamilyValues(css: string): Generator<string> {
  const scanner = new CssScanner(css);
  const visit = function* (block: CssBlock): Generator<string> {
    for (const item of scanner.scanBlock(block)) {
      if (item.type === 'declaration') {
        if (!item.malformed && takesFontFamily(item.name)) {
          yield css.slice(item.valueStart, item.valueEnd);
        }
      } else if (item.block && item.atName !== 'font-face') {
        yield* visit(item.block);
      }
    }
  };
  for (const rule of scanner.scanStylesheet()) {
    // `font-family` in `@font-face` names the family the rule defines
    if (rule.block && rule.atName !== 'font-face') {
      yield* visit(rule.block);
    }
  }
}

/**
 * The family names that the stylesheets' `font-family` values fall back
 * through, the custom properties that hold one included, in the order
 * first written.
 */
export function collectUsedFontFamilies(
  stylesheets: readonly { path: string; css: string }[],
): UsedFontFamily[] {
  const families = new Map<string, UsedFontFamily>();
  for (const { path, css } of stylesheets) {
    for (const value of fontFamilyValues(css)) {
      for (const entry of parseFontFamilyValue(value)) {
        if (entry.kind !== 'family') {
          continue;
        }
        const key = fontFamilyKey(entry.name);
        const family = families.get(key);
        if (!family) {
          families.set(key, { name: entry.name, paths: [path] });
        } else if (!family.paths.includes(path)) {
          family.paths.push(path);
        }
      }
    }
  }
  return [...families.values()];
}
