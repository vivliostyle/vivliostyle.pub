import { Link } from '@tanstack/react-router';
import { basename } from 'pathe';
import { useMemo, useSyncExternalStore } from 'react';
import { getVersion, subscribe, useSnapshot } from 'valtio';

import { Button } from '@v/ui/button';
import { Code, Trash2 } from '@v/ui/icon';
import { Skeleton } from '@v/ui/skeleton';
import { m } from '../../../generated/paraglide/messages';
import {
  FontCssEditError,
  serializeFontFamily,
} from '../../../libs/fonts/font-css';
import {
  isRemovableFace,
  type ProjectFont,
  type ProjectFontFace,
  type ProjectFontRemoval,
  type ProjectFontSource,
  type ProjectFontStylesheet,
  readProjectFonts,
} from '../../../libs/fonts/project-fonts';
import { pickFaceSamples } from '../../../libs/fonts/samples';
import {
  FONT_STYLESHEET_PATH,
  findCustomStylesheet,
} from '../../../libs/user-stylesheets/config';
import { $project, $sandbox, $theme } from '../../../stores/accessors';
import { removeProjectFonts } from '../../../stores/actions/fonts';
import {
  type FontProviderId,
  fontProviders,
} from '../../../stores/font-providers';
import { projectFontStyles } from '../../../stores/project-fonts';
import { fontShorthandOf, useFaceLoadState } from './face-load';

type Face = ProjectFontFace<FontProviderId>;
type FontStyles = ReturnType<typeof useSnapshot<typeof projectFontStyles>>;

const isInFontStylesheet = (face: Face) =>
  face.rule.path === FONT_STYLESHEET_PATH && isRemovableFace(face);

function sourceLabel(source: ProjectFontSource<FontProviderId>) {
  switch (source.kind) {
    case 'provider':
      return (
        fontProviders.find((it) => it.id === source.providerId)?.name ??
        source.providerId
      );
    case 'asset':
      return m.fonts_source_asset({ filename: basename(source.path) });
    case 'local':
      return m.fonts_source_local({ name: source.name });
    case 'external':
      return m.fonts_source_external({ host: hostOf(source.url) });
  }
}

function hostOf(url: string) {
  try {
    return new URL(url.startsWith('//') ? `https:${url}` : url).host || url;
  } catch {
    return url;
  }
}

function faceLabel(descriptors: Readonly<Record<string, string>>) {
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

function faceProblems(face: Face, styles: FontStyles): string[] {
  const { rule, source } = face;
  const problems = styles.unresolved
    .filter(
      (it) =>
        it.sheet.kind === 'project' &&
        it.sheet.path === rule.path &&
        it.start === rule.start,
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

export function FontList() {
  const themeSnap = useSnapshot($theme).valueOrThrow();
  const sandboxSnap = useSnapshot($sandbox).valueOrThrow();
  const styles = useSnapshot(projectFontStyles);
  const entryContext = sandboxSnap.vivliostyleConfig.entryContext || '';
  const { stylesheets } = themeSnap;

  const { fonts, stylesheets: imported } = useMemo(
    () =>
      readProjectFonts(stylesheets, { providers: fontProviders, entryContext }),
    [stylesheets, entryContext],
  );
  // Those of a provider read in full are shown by their families
  const otherStylesheets = imported.filter(
    (it) => !it.provider || !it.effective,
  );
  const fontCss =
    stylesheets.find((it) => it.path === FONT_STYLESHEET_PATH)?.css ?? '';

  return (
    // The grids here have one column that may shrink (`grid-cols-1`): an
    // auto column would widen to the samples, which do not wrap, and the pane
    // with it
    <div className="grid grid-cols-1 gap-8">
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
}: {
  font: ProjectFont<FontProviderId>;
  fontCss: string;
  styles: FontStyles;
}) {
  // A single face is deleted from its own row, which says what goes
  const removable =
    font.faces.length > 1 && font.faces.every(isInFontStylesheet);
  const keys = faceKeys(font.faces);
  return (
    <li className="rounded-md border bg-card">
      <div className="flex items-center justify-between gap-2 border-b px-3 py-2">
        <h4 className="truncate font-medium">{font.family}</h4>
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
      <ul className="divide-y">
        {font.faces.map((face, i) => (
          <FaceRow
            key={keys[i]}
            face={face}
            fontCss={fontCss}
            styles={styles}
          />
        ))}
      </ul>
    </li>
  );
}

function FaceRow({
  face,
  fontCss,
  styles,
}: {
  face: Face;
  fontCss: string;
  styles: FontStyles;
}) {
  const { descriptors } = face;
  const samples = pickFaceSamples(descriptors['unicode-range']);
  const font = fontShorthandOf(face.family, descriptors);
  // Every sync of the document's rules, also one that leaves the snapshot's
  // fields as they were, as when a font file is replaced at the same path
  const revision = useSyncExternalStore(
    (onChange) => subscribe(projectFontStyles, onChange),
    () => getVersion(projectFontStyles),
  );
  const load = useFaceLoadState(font, samples.join(''), revision);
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
            <span key={sample} className="flex h-[1lh] items-center">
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
            <span key={sample} className="block truncate">
              {sample}
            </span>
          ))}
        </div>
      )}
      {problems.map((problem) => (
        <p key={problem} className="text-xs text-destructive">
          {problem}
        </p>
      ))}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <span>{label}</span>
        {descriptors['unicode-range'] && (
          <span
            className="max-w-48 truncate font-mono"
            title={descriptors['unicode-range']}
          >
            {descriptors['unicode-range']}
          </span>
        )}
        <span>{sourceLabel(face.source)}</span>
        <span className="ms-auto">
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
          ) : (
            <DefinedElsewhere path={face.rule.path} />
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
            <DefinedElsewhere path={rule.path} />
          )}
        </span>
      </div>
    </li>
  );
}

/**
 * Rules of the stylesheets written by hand are edited there: the custom CSS
 * pane keeps its own copy of the CSS while open, which an edit from here
 * would be overwritten by. It edits only one of them, so the others link
 * nowhere.
 */
function DefinedElsewhere({ path }: { path: string }) {
  const { projectId } = useSnapshot($project).valueOrThrow();
  const { stylesheets } = useSnapshot($theme).valueOrThrow();
  const content = (
    <>
      <Code className="size-3" aria-hidden />
      {m.fonts_defined_in_custom_css({ path })}
    </>
  );
  if (findCustomStylesheet(stylesheets)?.path !== path) {
    return <span className="inline-flex items-center gap-1">{content}</span>;
  }
  return (
    <Link
      to="/projects/$projectId/custom-css"
      params={{ projectId }}
      search={{ mode: 'css' }}
      className="inline-flex items-center gap-1 underline-offset-4 hover:underline"
    >
      {content}
    </Link>
  );
}
