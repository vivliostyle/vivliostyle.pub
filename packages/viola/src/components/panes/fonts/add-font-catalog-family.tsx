import { useEffect, useId, useMemo, useRef, useState } from 'react';

import { Button } from '@v/ui/button';
import { Checkbox } from '@v/ui/checkbox';
import { ChevronLeft } from '@v/ui/icon';
import { Input } from '@v/ui/input';
import { m } from '../../../generated/paraglide/messages';
import type { FontCatalogFamily } from '../../../libs/fonts/catalog';
import { subsetOfLanguage } from '../../../libs/fonts/catalog-search';
import {
  type CatalogSampleFace,
  type CatalogSelection,
  defaultCatalogSelection,
  type FontStyleName,
  isEmptySelection,
  isVariableFamily,
  sameSelection,
  sampleCss2Family,
  sampleFacesOf,
  selectionFromCss2Family,
  selectionToCss2Family,
  staticFacesOf,
  stylesOf,
} from '../../../libs/fonts/catalog-selection';
import { findFamilyConflict } from '../../../libs/fonts/family-conflicts';
import type { FontProvider } from '../../../libs/fonts/provider';
import { findProviderFamily } from '../../../libs/fonts/provider-imports';
import {
  type FontSample,
  pickCatalogSample,
} from '../../../libs/fonts/samples';
import { FONT_STYLESHEET_PATH } from '../../../libs/user-stylesheets/config';
import { setProviderFontFamily } from '../../../stores/actions/fonts';
import type { FontProviderId } from '../../../stores/font-providers';
import type { AddFontTabProps } from './add-font-tabs';
import { type SampleFonts, useSampleFont } from './catalog-samples';
import { FamilyConflictNotice } from './family-conflict-notice';
import { categoryLabel, faceLabel } from './labels';
import { useProjectFonts, useThemeFonts } from './use-project-fonts';
import { useSampleLanguage } from './use-sample-language';

function axisLabel(tag: string) {
  switch (tag) {
    case 'wght':
      return m.fonts_catalog_axis_wght();
    case 'wdth':
      return m.fonts_catalog_axis_wdth();
    case 'opsz':
      return m.fonts_catalog_axis_opsz();
    case 'slnt':
      return m.fonts_catalog_axis_slnt();
    default:
      return tag;
  }
}

const styleLabel = (style: FontStyleName) =>
  style === 'italic'
    ? m.fonts_face_style_italic()
    : m.fonts_face_style_normal();

interface AxisDraft {
  tag: string;
  included: boolean;
  min: string;
  max: string;
}

/** What the inputs hold, which may not be a selection yet. */
type Draft =
  | Extract<CatalogSelection, { kind: 'static' }>
  | { kind: 'variable'; styles: FontStyleName[]; axes: AxisDraft[] };

function draftOf(
  family: FontCatalogFamily,
  selection: CatalogSelection,
): Draft {
  if (selection.kind === 'static') {
    return selection;
  }
  return {
    kind: 'variable',
    styles: selection.styles,
    axes: (family.axes ?? []).map(({ tag, min, max }) => {
      const chosen = selection.axes.find((it) => it.tag === tag);
      return {
        tag,
        included: !!chosen,
        min: String(chosen?.min ?? min),
        max: String(chosen?.max ?? max),
      };
    }),
  };
}

/** The selection the draft makes, with the axes whose values are out of range. */
function readDraft(
  family: FontCatalogFamily,
  draft: Draft,
): { selection: CatalogSelection; invalid: Set<string> } {
  if (draft.kind === 'static') {
    return { selection: draft, invalid: new Set() };
  }
  const invalid = new Set<string>();
  const axes = draft.axes.flatMap(({ tag, included, min, max }) => {
    if (!included) {
      return [];
    }
    const bounds = family.axes?.find((it) => it.tag === tag);
    const low = Math.min(Number(min), Number(max));
    const high = Math.max(Number(min), Number(max));
    if (
      !bounds ||
      min.trim() === '' ||
      max.trim() === '' ||
      !(low >= bounds.min && high <= bounds.max)
    ) {
      invalid.add(tag);
      return [];
    }
    return [{ tag, min: low, max: high }];
  });
  return {
    selection: { kind: 'variable', styles: draft.styles, axes },
    invalid,
  };
}

export function CatalogFamilyDetail({
  provider,
  family,
  subset,
  samples,
  onBack,
  onAdded,
}: AddFontTabProps & {
  provider: FontProvider<FontProviderId>;
  family: FontCatalogFamily;
  /** The subset the families are filtered by. */
  subset?: string;
  samples: SampleFonts;
  onBack: () => void;
}) {
  const headingId = useId();
  const backRef = useRef<HTMLButtonElement>(null);
  useEffect(() => backRef.current?.focus(), []);
  const project = useProjectFonts();
  const themeFonts = useThemeFonts();
  const existing = useMemo(() => {
    const asked = findProviderFamily(
      project.stylesheets,
      provider.id,
      family.family,
      FONT_STYLESHEET_PATH,
    );
    return asked && selectionFromCss2Family(family, asked);
  }, [project.stylesheets, provider.id, family]);
  const [draft, setDraft] = useState(() =>
    draftOf(family, existing ?? defaultCatalogSelection(family)),
  );
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const { selection, invalid } = readDraft(family, draft);
  const empty = isEmptySelection(selection);
  const unchanged = !!existing && sameSelection(existing, selection);
  const canSubmit = !busy && !empty && invalid.size === 0 && !unchanged;
  const conflict = findFamilyConflict(
    family.family,
    { kind: 'provider', providerId: provider.id, url: '' },
    { projectFonts: project.fonts, themeFonts },
  );
  const language = useSampleLanguage();
  const sample = pickCatalogSample(
    family,
    subset ?? subsetOfLanguage(language),
  );

  const handleSubmit = async () => {
    setBusy(true);
    setFailed(false);
    try {
      await setProviderFontFamily(
        provider.id,
        selectionToCss2Family(family.family, selection),
      );
      onAdded();
    } catch (error) {
      console.error(error);
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const sampleProps = { provider, family: family.family, samples, sample };

  return (
    <section
      aria-labelledby={headingId}
      className="grid h-full min-h-0 grid-cols-1 grid-rows-[auto_minmax(0,1fr)_auto] gap-3"
    >
      <header className="grid gap-1">
        <div>
          <Button
            ref={backRef}
            type="button"
            variant="ghost"
            size="sm"
            className="-ml-2"
            onClick={onBack}
          >
            <ChevronLeft />
            {m.fonts_catalog_back()}
          </Button>
        </div>
        <h3 id={headingId} className="truncate text-lg font-semibold">
          {family.family}
        </h3>
        <p className="text-xs text-muted-foreground">
          {categoryLabel(family.category)}
          {isVariableFamily(family) && ` · ${m.fonts_catalog_variable()}`}
        </p>
        {existing && (
          <p className="text-xs text-muted-foreground">
            {m.fonts_catalog_in_project()}
          </p>
        )}
      </header>

      <div className="-mx-1 grid min-h-0 grid-cols-1 content-start gap-4 overflow-auto px-1 pb-1">
        {draft.kind === 'static' ? (
          <fieldset className="grid gap-2">
            <legend className="mb-2 text-sm font-medium">
              {m.fonts_catalog_styles_label()}
            </legend>
            <ul className="divide-y rounded-md border">
              {staticFacesOf(family).map((face) => {
                const checked = draft.faces.some(
                  (it) => it.weight === face.weight && it.style === face.style,
                );
                return (
                  <StaticFaceRow
                    key={`${face.style}:${face.weight}`}
                    {...sampleProps}
                    face={{ style: face.style, axes: { wght: face.weight } }}
                    checked={checked}
                    onCheckedChange={(on) =>
                      setDraft({
                        kind: 'static',
                        faces: on
                          ? [...draft.faces, face]
                          : draft.faces.filter(
                              (it) =>
                                it.weight !== face.weight ||
                                it.style !== face.style,
                            ),
                      })
                    }
                  />
                );
              })}
            </ul>
          </fieldset>
        ) : (
          <>
            <fieldset className="grid gap-2">
              <legend className="mb-2 text-sm font-medium">
                {m.fonts_catalog_styles_label()}
              </legend>
              <div className="flex flex-wrap gap-4">
                {stylesOf(family).map((style) => (
                  <LabeledCheckbox
                    key={style}
                    label={styleLabel(style)}
                    checked={draft.styles.includes(style)}
                    onCheckedChange={(on) =>
                      setDraft({
                        ...draft,
                        styles: stylesOf(family).filter((it) =>
                          it !== style ? draft.styles.includes(it) : on,
                        ),
                      })
                    }
                  />
                ))}
              </div>
            </fieldset>
            <fieldset className="grid gap-2">
              <legend className="mb-1 text-sm font-medium">
                {m.fonts_catalog_axes_label()}
              </legend>
              <p className="text-xs text-muted-foreground">
                {m.fonts_catalog_axes_description()}
              </p>
              <ul className="grid gap-2">
                {draft.axes.map((axis, i) => (
                  <AxisRow
                    key={axis.tag}
                    axis={axis}
                    bounds={family.axes?.[i]}
                    invalid={invalid.has(axis.tag)}
                    onChange={(next) =>
                      setDraft({
                        ...draft,
                        axes: draft.axes.map((it) =>
                          it.tag === axis.tag ? next : it,
                        ),
                      })
                    }
                  />
                ))}
              </ul>
            </fieldset>
            <section className="grid gap-2">
              <h4 className="text-sm font-medium">
                {m.fonts_catalog_samples_label()}
              </h4>
              <ul className="divide-y rounded-md border">
                {sampleFacesOf(selection).map((face) => (
                  <li
                    key={`${face.style}:${face.axes.wght}`}
                    className="grid gap-0.5 px-3 py-2"
                  >
                    <span className="text-xs text-muted-foreground">
                      {faceLabel({
                        'font-style': face.style,
                        'font-weight': String(face.axes.wght ?? 400),
                      })}
                    </span>
                    <FaceSample {...sampleProps} face={face} />
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}
      </div>

      <footer className="grid gap-2">
        {conflict && (
          <FamilyConflictNotice conflict={conflict} renamable={false} />
        )}
        {empty && (
          <p className="text-xs text-muted-foreground">
            {m.fonts_catalog_nothing_chosen()}
          </p>
        )}
        {failed && (
          <p role="alert" className="text-sm text-destructive">
            {m.fonts_add_failed()}
          </p>
        )}
        <div className="flex justify-end">
          <Button
            type="button"
            disabled={!canSubmit}
            onClick={() => void handleSubmit()}
          >
            {existing ? m.fonts_catalog_update_submit() : m.fonts_add_submit()}
          </Button>
        </div>
      </footer>
    </section>
  );
}

function LabeledCheckbox({
  label,
  checked,
  onCheckedChange,
}: {
  label: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="flex items-center gap-2">
      <Checkbox
        id={id}
        checked={checked}
        onCheckedChange={(value) => onCheckedChange(value === true)}
      />
      <label htmlFor={id} className="text-sm">
        {label}
      </label>
    </div>
  );
}

interface SampleProps {
  provider: FontProvider;
  family: string;
  samples: SampleFonts;
  sample: FontSample;
  face: CatalogSampleFace;
}

function FaceSample({
  provider,
  family,
  samples,
  sample: { text, lang },
  face,
}: SampleProps) {
  const url = provider.buildStylesheetUrl({
    families: [sampleCss2Family(family, face)],
    ...(provider.features.textSubset && { text }),
  });
  const loaded = useSampleFont(samples, url, face, text);
  return (
    <span
      aria-hidden
      lang={loaded.state === 'failed' ? undefined : lang}
      dir="auto"
      className="block truncate text-xl leading-8 data-[state=failed]:text-muted-foreground data-[state=loading]:text-muted-foreground"
      data-state={loaded.state}
      style={
        loaded.state === 'loaded'
          ? {
              fontFamily: `"${loaded.family}"`,
              fontStyle: face.style,
              fontWeight: face.axes.wght,
            }
          : undefined
      }
    >
      {loaded.state === 'failed' ? m.fonts_sample_unavailable() : text}
    </span>
  );
}

function StaticFaceRow({
  checked,
  onCheckedChange,
  ...sampleProps
}: SampleProps & {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  const id = useId();
  const { face } = sampleProps;
  return (
    <li className="flex items-start gap-3 px-3 py-2">
      <Checkbox
        id={id}
        className="mt-0.5"
        checked={checked}
        onCheckedChange={(value) => onCheckedChange(value === true)}
      />
      <label htmlFor={id} className="grid min-w-0 flex-1 gap-0.5">
        <span className="text-xs text-muted-foreground">
          {faceLabel({
            'font-style': face.style,
            'font-weight': String(face.axes.wght ?? 400),
          })}
        </span>
        <FaceSample {...sampleProps} />
      </label>
    </li>
  );
}

function AxisRow({
  axis,
  bounds,
  invalid,
  onChange,
}: {
  axis: AxisDraft;
  bounds: { min: number; max: number } | undefined;
  invalid: boolean;
  onChange: (axis: AxisDraft) => void;
}) {
  const id = useId();
  const label = axisLabel(axis.tag);
  // The weight is what a variable family is chosen for
  const optional = axis.tag !== 'wght';
  return (
    <li className="grid gap-1">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <div className="flex min-w-32 items-center gap-2">
          {optional && (
            <Checkbox
              id={id}
              checked={axis.included}
              onCheckedChange={(value) =>
                onChange({ ...axis, included: value === true })
              }
            />
          )}
          <label htmlFor={optional ? id : `${id}-min`} className="text-sm">
            {label}
          </label>
        </div>
        <div className="flex items-center gap-1.5">
          <Input
            id={`${id}-min`}
            type="number"
            inputMode="decimal"
            className="h-8 w-24"
            aria-label={m.fonts_catalog_axis_min_aria({ axis: label })}
            min={bounds?.min}
            max={bounds?.max}
            disabled={!axis.included}
            aria-invalid={invalid}
            value={axis.min}
            onChange={(event) => onChange({ ...axis, min: event.target.value })}
          />
          <span aria-hidden>–</span>
          <Input
            type="number"
            inputMode="decimal"
            className="h-8 w-24"
            aria-label={m.fonts_catalog_axis_max_aria({ axis: label })}
            min={bounds?.min}
            max={bounds?.max}
            disabled={!axis.included}
            aria-invalid={invalid}
            value={axis.max}
            onChange={(event) => onChange({ ...axis, max: event.target.value })}
          />
        </div>
      </div>
      {invalid && bounds && (
        <p className="text-xs text-destructive">
          {m.fonts_catalog_axis_invalid({
            min: String(bounds.min),
            max: String(bounds.max),
          })}
        </p>
      )}
    </li>
  );
}
