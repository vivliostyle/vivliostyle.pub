import { Suspense, useState, useSyncExternalStore } from 'react';
import { getVersion, subscribe, useSnapshot } from 'valtio';

import { Button } from '@v/ui/button';
import { ArrowDown, ArrowUp, Combine, Pencil, Plus, Trash2 } from '@v/ui/icon';
import { Skeleton } from '@v/ui/skeleton';
import { m } from '../../../generated/paraglide/messages';
import {
  type CompositeFaceCoverage,
  compositeCoverage,
  faceCodePoints,
  groupCompositeFaces,
} from '../../../libs/fonts/font-composition';
import {
  FontCssEditError,
  serializeFontFamily,
} from '../../../libs/fonts/font-css';
import {
  isEditableFace,
  isMovableFace,
  isRemovableFace,
  type ProjectFont,
  type ProjectFontFace,
  type ProjectFontRemoval,
  type ProjectFontStylesheet,
} from '../../../libs/fonts/project-fonts';
import { type FontSample, pickFontSamples } from '../../../libs/fonts/samples';
import {
  ALL_CODE_POINTS,
  intersectRanges,
  parseUnicodeRange,
} from '../../../libs/fonts/unicode-range';
import { FONT_STYLESHEET_PATH } from '../../../libs/user-stylesheets/config';
import { $theme } from '../../../stores/accessors';
import {
  removeProjectFonts,
  swapProjectFontFaceOrder,
} from '../../../stores/actions/fonts';
import { openModalInUrl } from '../../../stores/actions/modal';
import {
  type FontProviderId,
  fontProviders,
} from '../../../stores/font-providers';
import { projectFontStyles } from '../../../stores/project-fonts';
import { CompositeFontDialog } from './composite-font-dialog';
import { CompositeSample } from './composite-sample';
import { CustomCssLink } from './custom-css-link';
import { FaceEditorDialog } from './face-editor-dialog';
import { fontShorthandOf, useFaceLoadState } from './face-load';
import { InstalledFontList } from './installed-font-list';
import { faceLabel, hostOf, sourceLabel } from './labels';
import { rangesLabel, selectionLabel } from './range-labels';
import { useFaceCodePoints } from './use-face-code-points';
import { useProjectFonts } from './use-project-fonts';
import { useSampleLanguage } from './use-sample-language';

type Face = ProjectFontFace<FontProviderId>;
type FontStyles = ReturnType<typeof useSnapshot<typeof projectFontStyles>>;

const isInFontStylesheet = (face: Face) =>
  face.rule.path === FONT_STYLESHEET_PATH && isRemovableFace(face);

const isEditableHere = (face: Face) =>
  isInFontStylesheet(face) && isEditableFace(face);

const isMovableHere = (face: Face) =>
  isInFontStylesheet(face) && isMovableFace(face);

function faceProblems(face: Face, styles: FontStyles): string[] {
  const { rule, source } = face;
  const problems = styles.unresolved
    .filter(
      (it) =>
        it.sheet.kind === 'project' &&
        it.sheet.path === rule.path &&
        it.start >= rule.start &&
        it.start < rule.end,
    )
    .map((it) => {
      switch (it.reason) {
        case 'reserved-family':
          return m.fonts_problem_reserved_family();
        case 'outside':
        case 'root-relative':
          return m.fonts_problem_outside({ url: it.url });
        case 'unsupported-scheme':
          return m.fonts_problem_unsupported_scheme({ url: it.url });
        default:
          return m.fonts_problem_unreadable({ url: it.url });
      }
    });
  if (rule.kind === 'import' && 'url' in source) {
    for (const failure of styles.failures) {
      if (failure.url === source.url) {
        problems.push(
          m.fonts_problem_stylesheet_failed({ message: failure.message }),
        );
      }
    }
    const family = face.family.toLowerCase();
    if (
      styles.reserved.some(
        (it) => it.url === source.url && it.family.toLowerCase() === family,
      )
    ) {
      problems.push(m.fonts_problem_reserved_family());
    }
  }
  return [...new Set(problems)];
}

async function remove(
  removal: ProjectFontRemoval<FontProviderId>,
  readFrom: string,
  question: string,
) {
  const removesAssets =
    removal.kind === 'faces' &&
    removal.faces.some((face) => face.source.kind === 'asset');
  const confirmation = removesAssets
    ? `${question} ${m.fonts_delete_files_kept()}`
    : question;
  if (!window.confirm(confirmation)) {
    return;
  }
  try {
    await removeProjectFonts(removal, readFrom);
  } catch (error) {
    console.error(error);
    window.alert(
      error instanceof FontCssEditError && error.code === 'not-found'
        ? m.fonts_delete_error()
        : m.fonts_delete_failed(),
    );
  }
}

async function swap(a: Face, b: Face, readFrom: string) {
  try {
    await swapProjectFontFaceOrder(a, b, readFrom);
  } catch (error) {
    console.error(error);
    window.alert(
      error instanceof FontCssEditError && error.code === 'not-found'
        ? m.fonts_reorder_error()
        : m.fonts_reorder_failed(),
    );
  }
}

export function FontList() {
  const { stylesheets } = useSnapshot($theme).valueOrThrow();
  const styles = useSnapshot(projectFontStyles);
  const { fonts, stylesheets: imported } = useProjectFonts();
  // Those of a provider read in full are shown by their families
  const otherStylesheets = imported.filter(
    (it) => !it.provider || !it.effective,
  );
  const fontCss =
    stylesheets.find((it) => it.path === FONT_STYLESHEET_PATH)?.css ?? '';
  const [composing, setComposing] = useState(false);
  const language = useSampleLanguage();
  const codePointsOf = useFaceCodePoints();
  const samplesOf = (face: Face) =>
    pickFontSamples(codePointsOf(face), language);

  return (
    // The grids here have one column that may shrink (`grid-cols-1`): an
    // auto column would widen to the samples, which do not wrap, and the pane
    // with it
    <div className="grid grid-cols-1 gap-8">
      <div className="grid grid-cols-1 justify-items-start gap-2">
        <p className="text-sm text-muted-foreground">
          {m.fonts_add_description()}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={() => void openModalInUrl('add-font')}>
            <Plus />
            {m.fonts_add_button()}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => setComposing(true)}
          >
            <Combine />
            {m.fonts_composite_new_button()}
          </Button>
        </div>
        {composing && <CompositeFontDialog open onOpenChange={setComposing} />}
      </div>
      {fonts.length === 0 ? (
        <p className="text-sm text-muted-foreground text-center py-8">
          {m.fonts_empty_state()}
        </p>
      ) : (
        <ul className="grid grid-cols-1 gap-4">
          {fonts.map((font) => (
            <FamilyCard
              key={font.family.toLowerCase()}
              font={font}
              fontCss={fontCss}
              styles={styles}
              samplesOf={samplesOf}
            />
          ))}
        </ul>
      )}
      {otherStylesheets.length > 0 && (
        <section className="grid grid-cols-1 gap-2">
          <h3 className="text-l font-bold">
            {m.fonts_stylesheets_section_title()}
          </h3>
          <p className="text-sm text-muted-foreground">
            {m.fonts_stylesheets_description()}
          </p>
          <ul className="grid grid-cols-1 gap-2">
            {otherStylesheets.map((stylesheet) => (
              <StylesheetRow
                key={`${stylesheet.rule.path}:${stylesheet.rule.start}`}
                stylesheet={stylesheet}
                fontCss={fontCss}
                styles={styles}
              />
            ))}
          </ul>
        </section>
      )}
      <Suspense fallback={null}>
        <InstalledFontList />
      </Suspense>
    </div>
  );
}

/**
 * Not by where the rule is, which moves with every edit before it; a face
 * whose source or descriptors changed is loaded anew.
 */
function faceKeys(faces: readonly Face[]) {
  const seen = new Map<string, number>();
  return faces.map((face) => {
    const key = JSON.stringify([
      face.rule.path,
      face.tuple,
      // The URL of a provider's stylesheet changes with its other faces
      face.source.kind === 'provider' ? face.source.providerId : face.source,
      face.descriptors,
    ]);
    const count = seen.get(key) ?? 0;
    seen.set(key, count + 1);
    return count === 0 ? key : `${key}#${count}`;
  });
}

function FamilyCard({
  font,
  fontCss,
  styles,
  samplesOf,
}: {
  font: ProjectFont<FontProviderId>;
  fontCss: string;
  styles: FontStyles;
  samplesOf: (face: Face) => FontSample[];
}) {
  // A single face is deleted from its own row, which says what goes
  const removable =
    font.faces.length > 1 && font.faces.every(isInFontStylesheet);
  const keys = faceKeys(font.faces);
  const numbered = font.faces.length > 1;
  const composites = compositesOf(font);
  // Reordered within the font stylesheet only, where the order is the source's
  const movable = font.faces.filter(isMovableHere);
  // A composite is made of the project's files and copies, which other sources would mix with
  const composable = font.faces.every(
    (face) =>
      isMovableHere(face) &&
      (face.source.kind === 'asset' || face.source.kind === 'provider-copy'),
  );
  const [composing, setComposing] = useState(false);
  return (
    <li className="rounded-md border bg-card">
      <div className="flex items-center justify-between gap-2 border-b px-3 py-2">
        <h4 className="truncate font-medium">{font.family}</h4>
        <div className="flex flex-wrap justify-end gap-1">
          {composable && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setComposing(true)}
            >
              <Combine />
              {m.fonts_composite_add_button()}
            </Button>
          )}
          {removable && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() =>
                remove(
                  { kind: 'faces', faces: font.faces },
                  fontCss,
                  m.fonts_delete_family_confirm({ family: font.family }),
                )
              }
            >
              <Trash2 />
              {m.fonts_delete_family_button()}
            </Button>
          )}
        </div>
      </div>
      {composing && (
        <CompositeFontDialog font={font} open onOpenChange={setComposing} />
      )}
      <ul className="divide-y">
        {font.faces.map((face, i) => {
          const at = movable.indexOf(face);
          const before = at > 0 ? movable[at - 1] : undefined;
          const after = at >= 0 ? movable[at + 1] : undefined;
          return (
            <FaceRow
              key={keys[i]}
              face={face}
              fontCss={fontCss}
              styles={styles}
              samples={samplesOf(face)}
              number={numbered ? i + 1 : undefined}
              composite={composites.get(face)}
              onMoveUp={before && (() => swap(before, face, fontCss))}
              onMoveDown={after && (() => swap(face, after, fontCss))}
            />
          );
        })}
      </ul>
      <CompositeSample font={font} />
    </li>
  );
}

interface CompositePlace {
  coverage: CompositeFaceCoverage;
  /** The faces that take characters from it, as `takenBy`, by number. */
  takenBy: { number: number; label: string }[];
}

/** A copy has only the characters its provider does of those it was cut to. */
const offeredBy = (face: Face) =>
  face.source.kind === 'provider-copy'
    ? faceCodePoints(face.descriptors)
    : ALL_CODE_POINTS;

function compositesOf(font: ProjectFont<FontProviderId>) {
  const places = new Map<Face, CompositePlace>();
  for (const group of groupCompositeFaces(font.faces)) {
    if (group.faces.length < 2) {
      continue;
    }
    const coverage = compositeCoverage(group.faces.map((it) => it.descriptors));
    group.faces.forEach((face, i) => {
      places.set(face, {
        coverage: coverage[i],
        takenBy: coverage[i].takenBy.map(({ index, ranges }) => {
          const taker = group.faces[index];
          return {
            number: font.faces.indexOf(taker) + 1,
            label: rangesLabel(
              ranges,
              intersectRanges(offeredBy(face), offeredBy(taker)),
            ),
          };
        }),
      });
    });
  }
  return places;
}

function RangeLabel({ value }: { value: string }) {
  const ranges = parseUnicodeRange(value);
  if (!ranges) {
    return (
      <span
        className="max-w-48 truncate font-mono text-destructive"
        title={m.fonts_range_written_invalid({ value })}
      >
        {value}
      </span>
    );
  }
  const label = rangesLabel(ranges);
  return (
    <span className="max-w-64 truncate" title={`${label}\n${value}`}>
      {label}
    </span>
  );
}

function CompositeNotes({ place }: { place: CompositePlace }) {
  const { coverage, takenBy } = place;
  if (coverage.effective.length === 0) {
    return (
      <p className="text-xs text-amber-700 dark:text-amber-400">
        {m.fonts_overlap_hidden()}
      </p>
    );
  }
  return takenBy.map(({ number, label }) => (
    <p
      key={number}
      className="truncate text-xs text-muted-foreground"
      title={label}
    >
      {m.fonts_overlap_taken({ number, ranges: label })}
    </p>
  ));
}

function FaceRow({
  face,
  fontCss,
  styles,
  samples,
  number,
  composite,
  onMoveUp,
  onMoveDown,
}: {
  face: Face;
  fontCss: string;
  styles: FontStyles;
  samples: readonly FontSample[];
  number?: number;
  composite?: CompositePlace;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const { descriptors } = face;
  const font = fontShorthandOf(face.family, descriptors);
  // Every sync of the document's rules, also one that leaves the snapshot's
  // fields as they were, as when a font file is replaced at the same path
  const revision = useSyncExternalStore(
    (onChange) => subscribe(projectFontStyles, onChange),
    () => getVersion(projectFontStyles),
  );
  const load = useFaceLoadState(
    font,
    samples.map((it) => it.text).join(''),
    revision,
  );
  const problems = faceProblems(face, styles);
  const label = faceLabel(descriptors);
  // Absent while the document's rules catch up with the CSS, as for a face just added
  const loading = load === 'loading' || (load === 'absent' && styles.pending);
  const failed =
    !loading &&
    (load === 'failed' || (load === 'absent' && problems.length > 0));

  return (
    <li className="grid grid-cols-1 gap-1 px-3 py-2">
      {loading ? (
        <div className="text-xl leading-normal" role="status">
          <span className="sr-only">{m.fonts_sample_loading()}</span>
          {samples.map((sample) => (
            <span key={sample.text} className="flex h-[1lh] items-center">
              <Skeleton className="h-[0.75lh] w-full" />
            </span>
          ))}
        </div>
      ) : failed ? (
        <p className="text-sm text-destructive">
          {m.fonts_sample_unavailable()}
        </p>
      ) : (
        <div
          className="text-xl leading-normal"
          style={{
            fontFamily: serializeFontFamily(face.family),
            fontWeight: descriptors['font-weight']?.trim().split(/\s+/)[0],
            fontStyle: descriptors['font-style']?.trim().split(/\s+/)[0],
            fontStretch: descriptors['font-stretch']?.trim().split(/\s+/)[0],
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
      )}
      {problems.map((problem) => (
        <p key={problem} className="text-xs text-destructive">
          {problem}
        </p>
      ))}
      {composite && <CompositeNotes place={composite} />}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
        {number !== undefined && (
          <span className="rounded bg-muted px-1.5 font-medium tabular-nums">
            <span aria-hidden>{number}</span>
            <span className="sr-only">
              {m.fonts_face_number_aria({ number })}
            </span>
          </span>
        )}
        <span>{label}</span>
        {face.source.kind === 'provider-copy' ? (
          <span>{selectionLabel(face.source.selection)}</span>
        ) : (
          descriptors['unicode-range'] !== undefined && (
            <RangeLabel value={descriptors['unicode-range']} />
          )
        )}
        <span>{sourceLabel(face.source)}</span>
        <span className="ms-auto flex items-center gap-1">
          {isMovableHere(face) && (onMoveUp || onMoveDown) && (
            <>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-6 px-1.5"
                disabled={!onMoveUp}
                onClick={onMoveUp}
                aria-label={m.fonts_move_up_aria()}
                title={m.fonts_move_up_aria()}
              >
                <ArrowUp />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-6 px-1.5"
                disabled={!onMoveDown}
                onClick={onMoveDown}
                aria-label={m.fonts_move_down_aria()}
                title={m.fonts_move_down_aria()}
              >
                <ArrowDown />
              </Button>
            </>
          )}
          {isEditableHere(face) && (
            <>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-6 px-2"
                onClick={() => setEditing(true)}
              >
                <Pencil />
                {m.fonts_edit_face_button()}
              </Button>
              {editing && (
                <FaceEditorDialog
                  face={face}
                  fontCss={fontCss}
                  open
                  onOpenChange={setEditing}
                />
              )}
            </>
          )}
          {isInFontStylesheet(face) ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-6 px-2"
              onClick={() =>
                remove(
                  { kind: 'faces', faces: [face] },
                  fontCss,
                  m.fonts_delete_face_confirm({
                    family: face.family,
                    face: label,
                  }),
                )
              }
            >
              <Trash2 />
              {m.fonts_delete_face_button()}
            </Button>
          ) : face.rule.kind === 'import' && face.source.kind === 'external' ? (
            <span>{m.fonts_face_of_stylesheet()}</span>
          ) : (
            <CustomCssLink
              path={face.rule.path}
              label={m.fonts_defined_in_custom_css({ path: face.rule.path })}
            />
          )}
        </span>
      </div>
    </li>
  );
}

function StylesheetRow({
  stylesheet,
  fontCss,
  styles,
}: {
  stylesheet: ProjectFontStylesheet<FontProviderId>;
  fontCss: string;
  styles: FontStyles;
}) {
  const { url, rule, effective, provider } = stylesheet;
  const name = provider
    ? fontProviders.find((it) => it.id === provider.id)?.name
    : hostOf(url);
  const failures = styles.failures.filter((it) => it.url === url);
  return (
    <li className="grid grid-cols-1 gap-1 rounded-md border bg-card px-3 py-2">
      <p className="truncate font-mono text-xs" title={url}>
        {url}
      </p>
      {!effective && (
        <p className="text-xs text-destructive">
          {m.fonts_stylesheet_ignored()}
        </p>
      )}
      {failures.map((failure) => (
        <p key={failure.message} className="text-xs text-destructive">
          {m.fonts_problem_stylesheet_failed({ message: failure.message })}
        </p>
      ))}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <span>{name}</span>
        <span className="ms-auto">
          {rule.path === FONT_STYLESHEET_PATH ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-6 px-2"
              onClick={() =>
                remove(
                  { kind: 'stylesheet', stylesheet },
                  fontCss,
                  m.fonts_delete_stylesheet_confirm({ url }),
                )
              }
            >
              <Trash2 />
              {m.fonts_delete_stylesheet_button()}
            </Button>
          ) : (
            <CustomCssLink
              path={rule.path}
              label={m.fonts_defined_in_custom_css({ path: rule.path })}
            />
          )}
        </span>
      </div>
    </li>
  );
}
