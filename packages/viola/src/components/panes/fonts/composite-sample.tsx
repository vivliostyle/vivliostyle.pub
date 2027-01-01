import { useId, useState } from 'react';

import { Input } from '@v/ui/input';
import { Label } from '@v/ui/label';
import { cn } from '@v/ui/lib/utils';
import { m } from '../../../generated/paraglide/messages';
import type { CodePointRanges } from '../../../libs/fonts/file/cmap';
import { FontFileError } from '../../../libs/fonts/file/sfnt';
import {
  assignCompositeFaces,
  compositeCoverage,
  groupCompositeFaces,
} from '../../../libs/fonts/font-composition';
import { serializeFontFamily } from '../../../libs/fonts/font-css';
import type {
  ProjectFont,
  ProjectFontFace,
} from '../../../libs/fonts/project-fonts';
import { compositeSampleOf } from '../../../libs/fonts/samples';
import type { FontProviderId } from '../../../stores/font-providers';
import { useFontFiles } from './add-font-files';
import { faceLabel, sourceLabel } from './labels';
import { faceColor } from './range-labels';
import { useSampleLanguage } from './use-sample-language';

type Face = ProjectFontFace<FontProviderId>;

const firstToken = (value: string | undefined) => value?.trim().split(/\s+/)[0];

/**
 * The faces of a family that make one composite, with which of them shows
 * each character of a sample, for every composite of more than one face.
 * Faces are numbered by their place in the family.
 */
export function CompositeSample({
  font,
}: {
  font: ProjectFont<FontProviderId>;
}) {
  const id = useId();
  const sample = compositeSampleOf(useSampleLanguage());
  const [written, setWritten] = useState<string>();
  const text = written ?? sample.text;
  const files = useFontFiles();
  // A face lacking a glyph passes the character to the faces before it
  const glyphsOf = (face: Face): CodePointRanges | undefined => {
    if (face.source.kind !== 'asset') {
      return;
    }
    const { path } = face.source;
    const metadata = files.find((it) => it.path === path)?.loaded?.metadata;
    return metadata && !(metadata instanceof FontFileError)
      ? metadata.codePoints
      : undefined;
  };
  const groups = groupCompositeFaces(font.faces).filter(
    (group) => group.faces.length > 1,
  );
  if (groups.length === 0) {
    return null;
  }
  return (
    <section className="grid grid-cols-1 gap-3 border-t px-3 py-3">
      <div className="grid grid-cols-1 gap-1">
        <Label htmlFor={id}>{m.fonts_composite_sample_label()}</Label>
        <Input
          id={id}
          value={text}
          onChange={(event) => setWritten(event.target.value)}
        />
      </div>
      {groups.map((group) => (
        <CompositeGroup
          key={group.key}
          font={font}
          faces={group.faces}
          text={text}
          lang={sample.lang}
          glyphsOf={glyphsOf}
          labelled={groups.length > 1}
        />
      ))}
    </section>
  );
}

function CompositeGroup({
  font,
  faces,
  text,
  lang,
  glyphsOf,
  labelled,
}: {
  font: ProjectFont<FontProviderId>;
  faces: readonly Face[];
  text: string;
  lang?: string;
  glyphsOf: (face: Face) => CodePointRanges | undefined;
  labelled: boolean;
}) {
  const numbers = faces.map((face) => font.faces.indexOf(face) + 1);
  const runs = assignCompositeFaces(
    compositeCoverage(faces.map((it) => it.descriptors)).map(
      ({ codePoints }, i) => ({ codePoints, glyphs: glyphsOf(faces[i]) }),
    ),
    text,
  );
  const { descriptors } = faces[0];
  return (
    <div className="grid grid-cols-1 gap-2">
      {labelled && (
        <p className="text-xs text-muted-foreground">
          {faceLabel(descriptors)}
        </p>
      )}
      <p
        lang={lang}
        dir="auto"
        className="text-xl leading-loose break-words"
        style={{
          fontFamily: serializeFontFamily(font.family),
          fontWeight: firstToken(descriptors['font-weight']),
          fontStyle: firstToken(descriptors['font-style']),
          fontStretch: firstToken(descriptors['font-stretch']),
        }}
      >
        {runs.map((run, i) => {
          const number = run.face === undefined ? undefined : numbers[run.face];
          return (
            <span
              key={i}
              title={
                number === undefined
                  ? m.fonts_composite_sample_no_face()
                  : m.fonts_composite_sample_face({ number })
              }
              className={cn(
                'underline decoration-2 underline-offset-4',
                number === undefined
                  ? 'decoration-dotted decoration-muted-foreground'
                  : faceColor(number).run,
              )}
            >
              {run.text}
            </span>
          );
        })}
      </p>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {faces.map((face, i) => (
          <li key={numbers[i]} className="inline-flex items-center gap-1">
            <span
              className={cn(
                'size-2.5 rounded-full',
                faceColor(numbers[i]).swatch,
              )}
              aria-hidden
            />
            <span className="font-medium tabular-nums">{numbers[i]}</span>
            {sourceLabel(face.source)}
          </li>
        ))}
        {runs.some((run) => run.face === undefined) && (
          <li className="inline-flex items-center gap-1">
            <span
              className="h-0 w-2.5 border-b-2 border-dotted border-muted-foreground"
              aria-hidden
            />
            {m.fonts_composite_sample_no_face()}
          </li>
        )}
      </ul>
    </div>
  );
}
