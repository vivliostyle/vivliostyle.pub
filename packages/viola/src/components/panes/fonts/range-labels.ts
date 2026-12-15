import { m } from '../../../generated/paraglide/messages';
import type { CodePointRanges } from '../../../libs/fonts/file/cmap';
import type { CopySelection } from '../../../libs/fonts/provider-copy';
import {
  ALL_CODE_POINTS,
  formatUnicodeRange,
  intersectRanges,
} from '../../../libs/fonts/unicode-range';
import {
  describeRanges,
  UNICODE_RANGE_PRESETS,
} from '../../../libs/fonts/unicode-range-presets';
import { presetLabel } from './unicode-range-field';

/**
 * Ranges by the presets they have in full, and the rest as code points. Where
 * only `within` can be in them, as for a copy, which has only the characters
 * its provider does, a preset is in full with all of it that is there.
 */
export function rangesLabel(
  ranges: CodePointRanges,
  within: CodePointRanges = ALL_CODE_POINTS,
): string {
  const scoped = UNICODE_RANGE_PRESETS.flatMap((preset) => {
    const there = intersectRanges(preset.ranges, within);
    return there.length > 0 ? [{ ...preset, ranges: there }] : [];
  });
  const { presets, rest } = describeRanges(ranges, scoped);
  return [
    ...presets.map(presetLabel),
    ...(rest.length > 0 ? [formatUnicodeRange(rest)] : []),
  ].join(m.fonts_range_separator());
}

export const selectionLabel = (selection: CopySelection) =>
  selection === 'all'
    ? m.fonts_range_all()
    : selection.map(presetLabel).join(m.fonts_range_separator());

/**
 * Tells faces apart by color in a sample, and by number where a color alone
 * would not do.
 */
const FACE_COLORS = [
  { run: 'bg-sky-500/15 decoration-sky-500', swatch: 'bg-sky-500' },
  { run: 'bg-amber-500/15 decoration-amber-500', swatch: 'bg-amber-500' },
  {
    run: 'bg-emerald-500/15 decoration-emerald-500',
    swatch: 'bg-emerald-500',
  },
  { run: 'bg-rose-500/15 decoration-rose-500', swatch: 'bg-rose-500' },
  { run: 'bg-violet-500/15 decoration-violet-500', swatch: 'bg-violet-500' },
  { run: 'bg-lime-500/15 decoration-lime-500', swatch: 'bg-lime-500' },
];

export const faceColor = (number: number) =>
  FACE_COLORS[(number - 1) % FACE_COLORS.length];
