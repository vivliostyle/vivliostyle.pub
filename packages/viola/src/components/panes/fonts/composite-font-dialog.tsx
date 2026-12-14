import { basename } from 'pathe';
import { useId, useState } from 'react';
import { useSnapshot } from 'valtio';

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
import { Skeleton } from '@v/ui/skeleton';
import { m } from '../../../generated/paraglide/messages';
import {
  FontAssetUrlError,
  faceDescriptorsOfMetadata,
  fontFaceFromMetadata,
  fontFamilyOfMetadata,
} from '../../../libs/fonts/face-from-metadata';
import {
  addedFamilyKey,
  findFamilyConflict,
} from '../../../libs/fonts/family-conflicts';
import type { FontMetadata } from '../../../libs/fonts/file/metadata';
import { FontFileError } from '../../../libs/fonts/file/sfnt';
import { groupCompositeFaces } from '../../../libs/fonts/font-composition';
import type { FontFaceInput } from '../../../libs/fonts/font-css';
import { fontFamilyKey } from '../../../libs/fonts/font-family-value';
import type { ProjectFont } from '../../../libs/fonts/project-fonts';
import { formatUnicodeRange } from '../../../libs/fonts/unicode-range';
import { FONT_STYLESHEET_PATH } from '../../../libs/user-stylesheets/config';
import { $sandbox } from '../../../stores/accessors';
import { addProjectFontFaces } from '../../../stores/actions/fonts';
import type { FontProviderId } from '../../../stores/font-providers';
import { useFontFiles } from './add-font-files';
import { FamilyConflictNotice } from './family-conflict-notice';
import { faceLabel } from './labels';
import {
  readUnicodeRangeDraft,
  type UnicodeRangeDraft,
  UnicodeRangeField,
} from './unicode-range-field';
import { useProjectFonts, useThemeFonts } from './use-project-fonts';

type Font = ProjectFont<FontProviderId>;

/** A font file of the project that a part can be made of. */
interface PartSource {
  path: string;
  metadata: FontMetadata;
}

interface PartDraft {
  key: number;
  path: string | undefined;
  range: UnicodeRangeDraft;
}

const SELECTING_KEYS = ['font-weight', 'font-style', 'font-stretch'] as const;

const selectingDescriptors = (descriptors: Readonly<Record<string, string>>) =>
  Object.fromEntries(
    SELECTING_KEYS.filter((name) => descriptors[name] !== undefined).map(
      (name) => [name, descriptors[name]],
    ),
  );

/** Each font file of the project that reads as a font. */
function usePartSources(): PartSource[] | undefined {
  const entries = useFontFiles();
  if (entries.some((entry) => !entry.loaded)) {
    return;
  }
  return entries.flatMap(({ path, loaded }) => {
    const metadata = loaded?.metadata;
    return metadata && !(metadata instanceof FontFileError)
      ? [{ path, metadata }]
      : [];
  });
}

/**
 * Adds faces of font files, each for some of the characters, that make one
 * composite font: to `font`, or to a family named here. Every part gets the
 * weight, style and width of the composite, which the browser selects faces
 * by before it looks at their ranges.
 */
export function CompositeFontDialog({
  font,
  open,
  onOpenChange,
}: {
  font?: Font;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[min(48rem,calc(100dvh-2rem))] flex-col sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {font
              ? m.fonts_composite_add_title({ family: font.family })
              : m.fonts_composite_new_title()}
          </DialogTitle>
          <DialogDescription>
            {m.fonts_composite_description()}
          </DialogDescription>
        </DialogHeader>
        <CompositeFontForm font={font} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function CompositeFontForm({
  font,
  onDone,
}: {
  font?: Font;
  onDone: () => void;
}) {
  const nameId = useId();
  const styleId = useId();
  const entryContext =
    useSnapshot($sandbox).valueOrThrow().vivliostyleConfig.entryContext || '';
  const projectFonts = useProjectFonts().fonts;
  const themeFonts = useThemeFonts();
  const sources = usePartSources();
  const groups = font ? groupCompositeFaces(font.faces) : [];
  const [name, setName] = useState('');
  const [groupKey, setGroupKey] = useState(groups[0]?.key);
  const [parts, setParts] = useState<PartDraft[]>(() =>
    font
      ? [
          {
            key: 0,
            path: undefined,
            range: { all: false, presets: [], rest: '' },
          },
        ]
      : [
          {
            key: 0,
            path: undefined,
            range: { all: true, presets: [], rest: '' },
          },
          {
            key: 1,
            path: undefined,
            range: { all: false, presets: [], rest: '' },
          },
        ],
  );
  const [nextKey, setNextKey] = useState(parts.length);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const family = font?.family ?? name.trim();
  const exists =
    !font &&
    projectFonts.some(
      (it) => fontFamilyKey(it.family) === addedFamilyKey(name),
    );
  const conflict =
    !font && family
      ? findFamilyConflict(
          family,
          { kind: 'asset', path: '' },
          { projectFonts, themeFonts },
        )
      : undefined;
  const sourceOf = (path: string | undefined) =>
    sources?.find((it) => it.path === path);
  const group = groups.find((it) => it.key === groupKey);
  const firstSource = sourceOf(parts[0]?.path);
  const selecting = group
    ? selectingDescriptors(group.faces[0].descriptors)
    : firstSource
      ? faceDescriptorsOfMetadata(firstSource.metadata)
      : undefined;

  const faces: FontFaceInput[] | undefined = (() => {
    if (!family || exists || !selecting) {
      return;
    }
    const out: FontFaceInput[] = [];
    for (const part of parts) {
      const source = sourceOf(part.path);
      const { ranges, invalid } = readUnicodeRangeDraft(part.range);
      if (!source || invalid.length > 0 || ranges?.length === 0) {
        return;
      }
      let face: FontFaceInput;
      try {
        face = fontFaceFromMetadata(source.metadata, {
          family,
          assetPath: source.path,
          stylesheetPath: FONT_STYLESHEET_PATH,
          entryContext,
        });
      } catch (error) {
        if (error instanceof FontAssetUrlError) return;
        throw error;
      }
      out.push({
        ...face,
        descriptors: {
          ...selecting,
          ...(ranges ? { 'unicode-range': formatUnicodeRange(ranges) } : {}),
        },
      });
    }
    return out;
  })();

  const updatePart = (key: number, patch: Partial<PartDraft>) =>
    setParts((prev) =>
      prev.map((it) => (it.key === key ? { ...it, ...patch } : it)),
    );

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!faces) {
      return;
    }
    setBusy(true);
    setFailed(false);
    try {
      await addProjectFontFaces(faces);
      onDone();
    } catch (error) {
      console.error(error);
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col gap-4">
      <div className="grid min-h-0 grid-cols-1 gap-6 overflow-y-auto px-1">
        {!font && (
          <div className="grid grid-cols-1 gap-1">
            <Label htmlFor={nameId}>{m.fonts_composite_family_label()}</Label>
            <Input
              id={nameId}
              value={name}
              onChange={(event) => setName(event.target.value)}
              aria-invalid={exists}
            />
            {exists && (
              <p className="text-xs text-destructive">
                {m.fonts_composite_family_exists()}
              </p>
            )}
            {!exists && conflict && (
              <FamilyConflictNotice conflict={conflict} renamable />
            )}
          </div>
        )}
        {groups.length > 1 && (
          <div className="grid grid-cols-1 gap-1">
            <Label htmlFor={styleId}>{m.fonts_composite_style_label()}</Label>
            <Select value={groupKey} onValueChange={setGroupKey}>
              <SelectTrigger id={styleId}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {groups.map((it) => (
                  <SelectItem key={it.key} value={it.key}>
                    {faceLabel(it.faces[0].descriptors)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        <p className="text-xs text-muted-foreground">
          {font
            ? m.fonts_composite_parts_note_add()
            : m.fonts_composite_parts_note()}
        </p>
        {sources === undefined ? (
          <Skeleton className="h-32 w-full" />
        ) : sources.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            {m.fonts_composite_no_files()}
          </p>
        ) : (
          <ol className="grid grid-cols-1 gap-4">
            {parts.map((part, i) => (
              <PartFields
                key={part.key}
                number={i + 1}
                part={part}
                sources={sources}
                removable={parts.length > 1}
                onChange={(patch) => updatePart(part.key, patch)}
                onRemove={() =>
                  setParts((prev) => prev.filter((it) => it.key !== part.key))
                }
              />
            ))}
          </ol>
        )}
        {sources && sources.length > 0 && (
          <div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setParts((prev) => [
                  ...prev,
                  {
                    key: nextKey,
                    path: undefined,
                    range: { all: false, presets: [], rest: '' },
                  },
                ]);
                setNextKey(nextKey + 1);
              }}
            >
              <Plus />
              {m.fonts_composite_add_part()}
            </Button>
          </div>
        )}
      </div>
      {failed && (
        <p role="alert" className="text-sm text-destructive">
          {m.fonts_add_failed()}
        </p>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          {m.common_cancel()}
        </Button>
        <Button type="submit" disabled={!faces || busy}>
          {m.fonts_composite_submit()}
        </Button>
      </DialogFooter>
    </form>
  );
}

function PartFields({
  number,
  part,
  sources,
  removable,
  onChange,
  onRemove,
}: {
  number: number;
  part: PartDraft;
  sources: readonly PartSource[];
  removable: boolean;
  onChange: (patch: Partial<PartDraft>) => void;
  onRemove: () => void;
}) {
  const id = useId();
  return (
    <li className="grid grid-cols-1 gap-3 rounded-md border p-3">
      <div className="grid grid-cols-1 gap-1">
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor={id}>{m.fonts_composite_part_label({ number })}</Label>
          {removable && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-6 px-2"
              onClick={onRemove}
            >
              <Trash2 />
              {m.fonts_composite_remove_part()}
            </Button>
          )}
        </div>
        <Select
          value={part.path ?? ''}
          onValueChange={(path) => onChange({ path })}
        >
          <SelectTrigger id={id}>
            <SelectValue placeholder={m.fonts_composite_pick_file()} />
          </SelectTrigger>
          <SelectContent>
            {sources.map(({ path, metadata }) => (
              <SelectItem key={path} value={path}>
                {fontFamilyOfMetadata(metadata) ?? basename(path)}
                <span className="text-xs text-muted-foreground">
                  {faceLabel(faceDescriptorsOfMetadata(metadata))} ·{' '}
                  {basename(path)}
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <UnicodeRangeField
        draft={part.range}
        onChange={(range) => onChange({ range })}
      />
    </li>
  );
}
