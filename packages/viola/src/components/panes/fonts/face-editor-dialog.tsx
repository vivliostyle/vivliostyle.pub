import { useId, useState } from 'react';

import { Button } from '@v/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@v/ui/dialog';
import { Plus, Trash2 } from '@v/ui/icon';
import { Input } from '@v/ui/input';
import { Label } from '@v/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@v/ui/select';
import { m } from '../../../generated/paraglide/messages';
import {
  FONT_DISPLAY_VALUES,
  FONT_STRETCH_KEYWORDS,
  parseFontWeight,
} from '../../../libs/fonts/face-descriptors';
import { FontCssEditError } from '../../../libs/fonts/font-css';
import type { ProjectFontFace } from '../../../libs/fonts/project-fonts';
import {
  formatUnicodeRange,
  parseUnicodeRange,
  rangesEqual,
} from '../../../libs/fonts/unicode-range';
import { updateProjectFontFaceDescriptors } from '../../../stores/actions/fonts';
import type { FontProviderId } from '../../../stores/font-providers';
import { isAcceptableDescriptorValue } from './descriptor-validation';
import {
  readUnicodeRangeDraft,
  type UnicodeRangeDraft,
  UnicodeRangeField,
  unicodeRangeDraftOf,
} from './unicode-range-field';

type Face = ProjectFontFace<FontProviderId>;

const FIELDS = [
  'font-weight',
  'font-style',
  'font-stretch',
  'font-display',
] as const;
type FieldName = (typeof FIELDS)[number];

const EDITED_APART = new Set<string>([
  ...FIELDS,
  'unicode-range',
  'font-family',
  'src',
]);

const WEIGHT_NAMES = [
  'Thin',
  'ExtraLight',
  'Light',
  'Regular',
  'Medium',
  'SemiBold',
  'Bold',
  'ExtraBold',
  'Black',
];

interface FieldOption {
  value: string;
  label: string;
}

function fieldOptions(name: FieldName): FieldOption[] {
  switch (name) {
    case 'font-weight':
      return WEIGHT_NAMES.map((label, i) => ({
        value: String((i + 1) * 100),
        label: `${(i + 1) * 100} ${label}`,
      }));
    case 'font-style':
      return [
        { value: 'normal', label: m.fonts_face_style_normal() },
        { value: 'italic', label: m.fonts_face_style_italic() },
        { value: 'oblique', label: m.fonts_face_style_oblique() },
      ];
    case 'font-stretch':
      return FONT_STRETCH_KEYWORDS.map((value) => ({ value, label: value }));
    case 'font-display':
      return FONT_DISPLAY_VALUES.map((value) => ({ value, label: value }));
  }
}

const FIELD_LABELS: Record<FieldName, () => string> = {
  'font-weight': () => m.fonts_face_editor_weight(),
  'font-style': () => m.fonts_face_editor_style(),
  'font-stretch': () => m.fonts_face_editor_stretch(),
  'font-display': () => m.fonts_face_editor_display(),
};

/** Descriptors a face is often given by hand, offered as names to type. */
const OTHER_DESCRIPTORS = [
  'font-feature-settings',
  'font-variation-settings',
  'font-named-instance',
  'size-adjust',
  'ascent-override',
  'descent-override',
  'line-gap-override',
];

function optionOf(
  name: FieldName,
  value: string,
  options: readonly FieldOption[],
) {
  const normalized = value.trim().toLowerCase();
  if (name === 'font-weight') {
    const weight = parseFontWeight(value);
    if (Array.isArray(weight) && weight[0] === weight[1]) {
      return options.find((it) => it.value === String(weight[0]));
    }
    return;
  }
  return options.find((it) => it.value === normalized);
}

const UNSET = '__unset';
const CUSTOM = '__custom';

interface FieldDraft {
  value: string | null;
  custom: boolean;
}

function DescriptorField({
  name,
  draft,
  onChange,
}: {
  name: FieldName;
  draft: FieldDraft;
  onChange: (draft: FieldDraft) => void;
}) {
  const id = useId();
  // A value read from the rule counts as one the user has already given
  const [touched, setTouched] = useState(draft.value !== null);
  const options = fieldOptions(name);
  const selected =
    draft.value === null
      ? UNSET
      : draft.custom
        ? CUSTOM
        : (optionOf(name, draft.value, options)?.value ?? CUSTOM);
  const invalid =
    draft.value !== null && !isAcceptableDescriptorValue(name, draft.value);
  const shownInvalid = invalid && touched;
  return (
    <div className="grid grid-cols-1 gap-1">
      <Label htmlFor={id}>{FIELD_LABELS[name]()}</Label>
      <div className="flex flex-wrap gap-2">
        <Select
          value={selected}
          onValueChange={(value) => {
            if (value === UNSET) {
              onChange({ value: null, custom: false });
            } else if (value === CUSTOM) {
              onChange({ value: draft.value ?? '', custom: true });
            } else {
              onChange({ value, custom: false });
            }
          }}
        >
          <SelectTrigger id={id} className="min-w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={UNSET}>{m.fonts_face_editor_unset()}</SelectItem>
            {options.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
            <SelectItem value={CUSTOM}>
              {m.fonts_face_editor_custom()}
            </SelectItem>
          </SelectContent>
        </Select>
        {selected === CUSTOM && (
          <Input
            value={draft.value ?? ''}
            className="w-auto min-w-40 flex-1 font-mono"
            aria-label={m.fonts_face_editor_custom_value_aria({
              descriptor: name,
            })}
            aria-invalid={shownInvalid}
            aria-describedby={shownInvalid ? `${id}-invalid` : undefined}
            onChange={(event) =>
              onChange({ value: event.target.value, custom: true })
            }
            onBlur={() => setTouched(true)}
          />
        )}
      </div>
      {shownInvalid && (
        <p id={`${id}-invalid`} className="text-xs text-destructive">
          {m.fonts_face_editor_invalid_value()}
        </p>
      )}
    </div>
  );
}

interface OtherDraft {
  key: number;
  name: string;
  value: string;
  /** Whether the row has been left once, before which its problem is not shown. */
  touched?: boolean;
}

/** A row added and left empty is not written. */
const isBlankRow = (other: OtherDraft) =>
  other.name.trim() === '' && other.value.trim() === '';

function otherProblem(
  other: OtherDraft,
  others: readonly OtherDraft[],
): string | undefined {
  const name = other.name.trim().toLowerCase();
  if (!/^[a-z][a-z-]*$/.test(name)) {
    return m.fonts_face_editor_invalid_name();
  }
  if (EDITED_APART.has(name)) {
    return m.fonts_face_editor_edited_apart();
  }
  if (
    others.some((it) => it !== other && it.name.trim().toLowerCase() === name)
  ) {
    return m.fonts_face_editor_duplicate_name();
  }
  if (!isAcceptableDescriptorValue(name, other.value)) {
    return m.fonts_face_editor_invalid_value();
  }
}

function initialDraft(descriptors: Readonly<Record<string, string>>) {
  const fields = Object.fromEntries(
    FIELDS.map((name) => {
      const value = descriptors[name] ?? null;
      return [
        name,
        {
          value,
          custom: value !== null && !optionOf(name, value, fieldOptions(name)),
        },
      ];
    }),
  ) as Record<FieldName, FieldDraft>;
  const others: OtherDraft[] = Object.entries(descriptors)
    .filter(([name]) => !EDITED_APART.has(name))
    .map(([name, value], key) => ({ key, name, value, touched: true }));
  return {
    fields,
    range: unicodeRangeDraftOf(descriptors['unicode-range']),
    others,
  };
}

/** The descriptors to change: only those edited, so the rest stay as written. */
function changesOf(
  descriptors: Readonly<Record<string, string>>,
  draft: ReturnType<typeof initialDraft>,
): Record<string, string | null> {
  const changes: Record<string, string | null> = {};
  for (const name of FIELDS) {
    const { value } = draft.fields[name];
    if (value?.trim() !== descriptors[name]?.trim()) {
      changes[name] = value;
    }
  }
  const { ranges } = readUnicodeRangeDraft(draft.range);
  const written = descriptors['unicode-range'];
  const current =
    written === undefined ? undefined : parseUnicodeRange(written);
  if (ranges === undefined) {
    if (written !== undefined) {
      changes['unicode-range'] = null;
    }
  } else if (!current || !rangesEqual(current, ranges)) {
    changes['unicode-range'] = formatUnicodeRange(ranges);
  }
  // Removals first: a row renamed to, or added as, a name another row had
  // must not have its value taken off by that row's removal
  const others = draft.others.filter((it) => !isBlankRow(it));
  const kept = new Set(others.map((it) => it.name.trim().toLowerCase()));
  for (const name of Object.keys(descriptors)) {
    if (!EDITED_APART.has(name) && !kept.has(name)) {
      changes[name] = null;
    }
  }
  for (const other of others) {
    const name = other.name.trim().toLowerCase();
    if (descriptors[name] !== other.value) {
      changes[name] = other.value;
    }
  }
  return changes;
}

export function FaceEditorDialog({
  face,
  fontCss,
  open,
  onOpenChange,
}: {
  face: Face;
  /** The font stylesheet the face was read from. */
  fontCss: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[min(44rem,calc(100dvh-2rem))] flex-col sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {m.fonts_face_editor_title({ family: face.family })}
          </DialogTitle>
          <DialogDescription>
            {m.fonts_face_editor_description()}
          </DialogDescription>
        </DialogHeader>
        <FaceEditorForm
          face={face}
          fontCss={fontCss}
          onDone={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

function FaceEditorForm({
  face,
  fontCss,
  onDone,
}: {
  face: Face;
  fontCss: string;
  onDone: () => void;
}) {
  const id = useId();
  const [draft, setDraft] = useState(() => initialDraft(face.descriptors));
  const [nextKey, setNextKey] = useState(draft.others.length);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const setField = (name: FieldName, field: FieldDraft) =>
    setDraft((prev) => ({
      ...prev,
      fields: { ...prev.fields, [name]: field },
    }));
  const setRange = (range: UnicodeRangeDraft) =>
    setDraft((prev) => ({ ...prev, range }));
  const setOthers = (update: (others: OtherDraft[]) => OtherDraft[]) =>
    setDraft((prev) => ({ ...prev, others: update(prev.others) }));

  const range = readUnicodeRangeDraft(draft.range);
  const valid =
    FIELDS.every((name) => {
      const { value } = draft.fields[name];
      return value === null || isAcceptableDescriptorValue(name, value);
    }) &&
    range.invalid.length === 0 &&
    range.ranges?.length !== 0 &&
    draft.others.every(
      (it) => isBlankRow(it) || !otherProblem(it, draft.others),
    );

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    const changes = changesOf(face.descriptors, draft);
    if (Object.keys(changes).length === 0) {
      onDone();
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      await updateProjectFontFaceDescriptors(face, fontCss, changes);
      onDone();
    } catch (cause) {
      console.error(cause);
      setError(
        cause instanceof FontCssEditError && cause.code === 'not-found'
          ? m.fonts_face_editor_changed()
          : m.fonts_face_editor_failed(),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} className="flex min-h-0 flex-1 flex-col gap-4">
      <div className="grid min-h-0 grid-cols-1 gap-6 overflow-y-auto px-1">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {FIELDS.map((name) => (
            <DescriptorField
              key={name}
              name={name}
              draft={draft.fields[name]}
              onChange={(field) => setField(name, field)}
            />
          ))}
        </div>
        <UnicodeRangeField draft={draft.range} onChange={setRange} />
        <fieldset className="grid grid-cols-1 gap-2">
          <legend className="mb-1 text-sm font-medium">
            {m.fonts_face_editor_others_label()}
          </legend>
          <datalist id={`${id}-names`}>
            {OTHER_DESCRIPTORS.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
          {draft.others.map((other) => {
            const problem =
              other.touched && !isBlankRow(other)
                ? otherProblem(other, draft.others)
                : undefined;
            const problemId = `${id}-other-${other.key}-problem`;
            const update = (patch: Partial<OtherDraft>) =>
              setOthers((others) =>
                others.map((it) =>
                  it.key === other.key ? { ...it, ...patch } : it,
                ),
              );
            return (
              <div key={other.key} className="grid grid-cols-1 gap-1">
                <div className="flex gap-2">
                  <Input
                    value={other.name}
                    list={`${id}-names`}
                    className="w-2/5 font-mono"
                    aria-label={m.fonts_face_editor_other_name_aria()}
                    aria-invalid={problem !== undefined}
                    aria-describedby={problem ? problemId : undefined}
                    onChange={(event) => update({ name: event.target.value })}
                    onBlur={() => update({ touched: true })}
                  />
                  <Input
                    value={other.value}
                    className="flex-1 font-mono"
                    aria-label={m.fonts_face_editor_other_value_aria()}
                    aria-invalid={problem !== undefined}
                    aria-describedby={problem ? problemId : undefined}
                    onChange={(event) => update({ value: event.target.value })}
                    onBlur={() => update({ touched: true })}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={m.fonts_face_editor_other_remove_aria()}
                    onClick={() =>
                      setOthers((others) =>
                        others.filter((it) => it.key !== other.key),
                      )
                    }
                  >
                    <Trash2 />
                  </Button>
                </div>
                {problem && (
                  <p id={problemId} className="text-xs text-destructive">
                    {problem}
                  </p>
                )}
              </div>
            );
          })}
          <div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setOthers((others) => [
                  ...others,
                  { key: nextKey, name: '', value: '' },
                ]);
                setNextKey(nextKey + 1);
              }}
            >
              <Plus />
              {m.fonts_face_editor_other_add()}
            </Button>
          </div>
        </fieldset>
      </div>
      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          {m.common_cancel()}
        </Button>
        <Button type="submit" disabled={!valid || busy}>
          {m.fonts_face_editor_save()}
        </Button>
      </DialogFooter>
    </form>
  );
}
