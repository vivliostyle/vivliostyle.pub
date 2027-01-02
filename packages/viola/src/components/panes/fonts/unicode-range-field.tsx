import { useId, useState } from 'react';

import { Checkbox } from '@v/ui/checkbox';
import { Input } from '@v/ui/input';
import { Label } from '@v/ui/label';
import { RadioGroup, RadioGroupItem } from '@v/ui/radio';
import { m } from '../../../generated/paraglide/messages';
import type { CodePointRanges } from '../../../libs/fonts/file/cmap';
import {
  formatUnicodeRange,
  intersectRanges,
  parseUnicodeRange,
  readUnicodeRangeInput,
  subtractRanges,
  unionRanges,
} from '../../../libs/fonts/unicode-range';
import {
  describeRanges,
  UNICODE_RANGE_PRESETS,
  type UnicodeRangePresetId,
} from '../../../libs/fonts/unicode-range-presets';

export interface UnicodeRangeDraft {
  all: boolean;
  presets: readonly UnicodeRangePresetId[];
  /** Ranges no preset names, as typed. */
  rest: string;
}

export function unicodeRangeDraftOf(
  value: string | undefined,
): UnicodeRangeDraft {
  if (value === undefined) {
    return { all: true, presets: [], rest: '' };
  }
  const ranges = parseUnicodeRange(value);
  if (!ranges) {
    // Shown as written, so that it can be fixed
    return { all: false, presets: [], rest: value };
  }
  const { presets, rest } = describeRanges(ranges);
  return { all: false, presets, rest: formatUnicodeRange(rest) };
}

/**
 * The ranges the draft stands for; `invalid` lists what of the typed ranges
 * CSS would not read. `undefined` ranges for every character.
 */
export function readUnicodeRangeDraft(draft: UnicodeRangeDraft): {
  ranges: CodePointRanges | undefined;
  invalid: string[];
} {
  if (draft.all) {
    return { ranges: undefined, invalid: [] };
  }
  const typed = readUnicodeRangeInput(draft.rest);
  return {
    ranges: unionRanges(
      typed.ranges,
      ...UNICODE_RANGE_PRESETS.filter((it) =>
        draft.presets.includes(it.id),
      ).map((it) => it.ranges),
    ),
    invalid: typed.invalid,
  };
}

const PRESET_LABELS: Record<UnicodeRangePresetId, () => string> = {
  latin: () => m.fonts_range_preset_latin(),
  digits: () => m.fonts_range_preset_digits(),
  kana: () => m.fonts_range_preset_kana(),
  kanji: () => m.fonts_range_preset_kanji(),
  'cjk-punctuation': () => m.fonts_range_preset_cjk_punctuation(),
  'fullwidth-alphanumerics': () =>
    m.fonts_range_preset_fullwidth_alphanumerics(),
};

export const presetLabel = (id: UnicodeRangePresetId) => PRESET_LABELS[id]();

export function UnicodeRangeField({
  draft,
  onChange,
  typed = true,
}: {
  draft: UnicodeRangeDraft;
  onChange: (draft: UnicodeRangeDraft) => void;
  /** Whether ranges can be typed besides the presets. */
  typed?: boolean;
}) {
  const id = useId();
  // Ranges read from the rule count as ones the user has already given
  const [touched, setTouched] = useState(draft.rest !== '');
  const { ranges, invalid } = readUnicodeRangeDraft(draft);
  const typedRanges = readUnicodeRangeInput(draft.rest).ranges;
  const empty = ranges !== undefined && ranges.length === 0;
  const problem = touched && (invalid.length > 0 || empty);

  const togglePreset = (presetId: UnicodeRangePresetId, on: boolean) => {
    const preset = UNICODE_RANGE_PRESETS.find((it) => it.id === presetId);
    const presets = on
      ? [...draft.presets, presetId]
      : draft.presets.filter((it) => it !== presetId);
    // The typed ranges keep only what no checked preset has, so that the
    // field shows what the checkboxes do not
    const rest =
      on && preset && invalid.length === 0
        ? formatUnicodeRange(subtractRanges(typedRanges, preset.ranges))
        : draft.rest;
    setTouched(true);
    onChange({ ...draft, presets, rest });
  };

  return (
    <fieldset
      className="grid grid-cols-1 gap-3"
      aria-describedby={!typed && problem ? `${id}-presets-note` : undefined}
    >
      <legend className="mb-2 text-sm font-medium">
        {m.fonts_range_label()}
      </legend>
      <RadioGroup
        value={draft.all ? 'all' : 'some'}
        onValueChange={(value) => onChange({ ...draft, all: value === 'all' })}
        className="grid grid-cols-1 gap-2"
      >
        <div className="flex items-center gap-2">
          <RadioGroupItem value="all" id={`${id}-all`} />
          <Label htmlFor={`${id}-all`}>{m.fonts_range_all()}</Label>
        </div>
        <div className="flex items-center gap-2">
          <RadioGroupItem value="some" id={`${id}-some`} />
          <Label htmlFor={`${id}-some`}>{m.fonts_range_some()}</Label>
        </div>
      </RadioGroup>
      {!draft.all && (
        <div className="grid grid-cols-1 gap-3 ps-6">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {UNICODE_RANGE_PRESETS.map((preset) => {
              const checked = draft.presets.includes(preset.id);
              const partly =
                !checked &&
                intersectRanges(typedRanges, preset.ranges).length > 0;
              return (
                <div key={preset.id} className="flex items-center gap-2">
                  <Checkbox
                    id={`${id}-${preset.id}`}
                    checked={checked || (partly && 'indeterminate')}
                    onCheckedChange={(value) =>
                      togglePreset(preset.id, value === true)
                    }
                  />
                  <Label
                    htmlFor={`${id}-${preset.id}`}
                    title={formatUnicodeRange(preset.ranges)}
                  >
                    {presetLabel(preset.id)}
                  </Label>
                </div>
              );
            })}
          </div>
          {!typed && problem && (
            <p id={`${id}-presets-note`} className="text-xs text-destructive">
              {m.fonts_range_empty_presets()}
            </p>
          )}
          {typed && (
            <div className="grid grid-cols-1 gap-1">
              <Label htmlFor={`${id}-rest`}>{m.fonts_range_rest_label()}</Label>
              <Input
                id={`${id}-rest`}
                value={draft.rest}
                placeholder="U+2026, U+2014-2015"
                className="font-mono"
                aria-invalid={problem}
                aria-describedby={`${id}-rest-note`}
                onChange={(event) =>
                  onChange({ ...draft, rest: event.target.value })
                }
                onBlur={() => setTouched(true)}
              />
              <p
                id={`${id}-rest-note`}
                className={
                  problem
                    ? 'text-xs text-destructive'
                    : 'text-xs text-muted-foreground'
                }
              >
                {problem && invalid.length > 0
                  ? m.fonts_range_invalid({ tokens: invalid.join(', ') })
                  : problem
                    ? m.fonts_range_empty()
                    : m.fonts_range_rest_note()}
              </p>
            </div>
          )}
        </div>
      )}
    </fieldset>
  );
}
