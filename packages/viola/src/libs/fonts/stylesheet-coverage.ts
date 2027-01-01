import type { CodePointRanges } from './file/cmap';
import { scanFontCss } from './font-css';
import { fontFamilyKey } from './font-family-value';
import { parseUnicodeRange, unionRanges } from './unicode-range';

/**
 * The characters the faces of each family in the stylesheet `css` cover
 * together, by `fontFamilyKey`. A family with a face that tells no range is
 * left out: that face may have any character.
 */
export function readStylesheetCoverage(
  css: string,
): Map<string, CodePointRanges> {
  const families = new Map<string, (CodePointRanges | undefined)[]>();
  for (const { family, descriptors } of scanFontCss(css).faces) {
    if (!family) {
      continue;
    }
    const written = descriptors['unicode-range']?.value;
    const key = fontFamilyKey(family);
    const ranges = families.get(key) ?? [];
    ranges.push(written === undefined ? undefined : parseUnicodeRange(written));
    families.set(key, ranges);
  }
  const coverage = new Map<string, CodePointRanges>();
  for (const [key, ranges] of families) {
    if (ranges.every((it) => it !== undefined)) {
      coverage.set(key, unionRanges(...ranges));
    }
  }
  return coverage;
}
