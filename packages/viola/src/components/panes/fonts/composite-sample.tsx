import { useId, useState } from 'react';

import { Input } from '@v/ui/input';
import { Label } from '@v/ui/label';
import { cn } from '@v/ui/lib/utils';
import { m } from '../../../generated/paraglide/messages';
import {
  assignCompositeFaces,
  faceCodePoints,
  groupCompositeFaces,
} from '../../../libs/fonts/font-composition';
import { serializeFontFamily } from '../../../libs/fonts/font-css';
import type {
  ProjectFont,
  ProjectFontFace,
} from '../../../libs/fonts/project-fonts';
import { compositeSampleOf } from '../../../libs/fonts/samples';
import type { FontProviderId } from '../../../stores/font-providers';
import { faceLabel, sourceName } from './labels';
import { faceColor } from './range-labels';
import type { FaceGlyphs } from './use-face-glyphs';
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
  glyphsOf,
}: {
  font: ProjectFont<FontProviderId>;
  glyphsOf: FaceGlyphs;
}) {
  const id = useId();
  const sample = compositeSampleOf(useSampleLanguage());
  const [written, setWritten] = useState<string>();
  const text = written ?? sample.text;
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
  glyphsOf: FaceGlyphs;
  labelled: boolean;
}) {
  const numbers = faces.map((face) => font.faces.indexOf(face) + 1);
  const runs = assignCompositeFaces(
    faces.map((face) => ({
      codePoints: faceCodePoints(face.descriptors),
      glyphs: glyphsOf(face),
    })),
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
            {sourceName(face)}
          </li>
        ))}
      </ul>
      {runs.some((run) => run.face === undefined) && (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          {/* A dotted line alone reads as an ellipsis */}
          <span
            className="underline decoration-dotted decoration-2 underline-offset-4"
            aria-hidden
          >
            A
          </span>
          {m.fonts_composite_sample_no_face()}
        </p>
      )}
    </div>
  );
}
