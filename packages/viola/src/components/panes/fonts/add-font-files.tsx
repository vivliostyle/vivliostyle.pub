import { basename, extname } from 'pathe';
import { useEffect, useId, useMemo, useState } from 'react';
import { useSnapshot } from 'valtio';

import { Button } from '@v/ui/button';
import { Checkbox } from '@v/ui/checkbox';
import { Upload } from '@v/ui/icon';
import { Input } from '@v/ui/input';
import { Label } from '@v/ui/label';
import { Skeleton } from '@v/ui/skeleton';
import { m } from '../../../generated/paraglide/messages';
import { getLocale } from '../../../generated/paraglide/runtime';
import {
  FontAssetUrlError,
  faceDescriptorsOfMetadata,
  fontAssetUrl,
  fontFamilyOfMetadata,
} from '../../../libs/fonts/face-from-metadata';
import {
  addedFamilyKey,
  type FamilyConflict,
  findFamilyConflict,
} from '../../../libs/fonts/family-conflicts';
import type { FontMetadata } from '../../../libs/fonts/file/metadata';
import { NAME_ID, resolveName } from '../../../libs/fonts/file/names';
import { FontFileError } from '../../../libs/fonts/file/sfnt';
import {
  type LoadedFontAsset,
  loadFontAsset,
  useDocumentFontFace,
} from '../../../libs/fonts/font-asset';
import { fontFamilyKey } from '../../../libs/fonts/font-family-value';
import { pickFontSamples } from '../../../libs/fonts/samples';
import { categorizeAsset, getMediaAccept } from '../../../libs/media';
import { openFilePicker } from '../../../libs/open-file-picker';
import type { SandboxFile } from '../../../libs/sandbox/file';
import { FONT_STYLESHEET_PATH } from '../../../libs/user-stylesheets/config';
import { $sandbox } from '../../../stores/accessors';
import { addFontAssets } from '../../../stores/actions/fonts';
import type { FontProviderId } from '../../../stores/font-providers';
import { uploadProblemMessage } from '../media/font-section';
import { type UploadProblem, uploadMediaFiles } from '../media/upload-media';
import type { AddFontTabProps } from './add-font-tabs';
import { FamilyConflictNotice } from './family-conflict-notice';
import { FontFileFamilyName } from './font-file-family-name';
import { faceLabel } from './labels';
import {
  usedFontAssetPaths,
  useProjectFonts,
  useThemeFonts,
} from './use-project-fonts';

export interface FontFileEntry {
  path: string;
  file: SandboxFile;
  loaded?: LoadedFontAsset;
}

interface ReadyFile extends FontFileEntry {
  metadata: FontMetadata;
  face: FontFace | null;
  /** Why the file cannot be added as it is. */
  problem?: string;
}

interface FamilyGroup {
  /** The family the files name, which they are added as unless renamed. */
  family: string;
  files: ReadyFile[];
}

/** Every font file the project has, read as each finishes loading. */
export function useFontFiles(): FontFileEntry[] {
  const $$sandbox = $sandbox.valueOrThrow();
  const files = useSnapshot($$sandbox.files);
  const entries = useMemo(
    () =>
      Object.keys(files)
        .filter((path) => categorizeAsset(path) === 'font')
        .sort()
        .map((path) => ({ path, file: $$sandbox.files[path] })),
    [files, $$sandbox],
  );
  const [loaded, setLoaded] = useState(
    () => new Map<SandboxFile, LoadedFontAsset>(),
  );
  useEffect(() => {
    let cancelled = false;
    for (const { file } of entries) {
      loadFontAsset(file).then((result) => {
        if (!cancelled) {
          setLoaded((prev) =>
            prev.get(file) === result ? prev : new Map(prev).set(file, result),
          );
        }
      });
    }
    return () => {
      cancelled = true;
    };
  }, [entries]);
  return entries.map((entry) => ({
    ...entry,
    loaded: loaded.get(entry.file),
  }));
}

const styleSortKey = ({ metadata }: ReadyFile) =>
  (metadata.weight ?? 400) + (metadata.italic ? 0.5 : 0);

function groupByFamily(files: readonly ReadyFile[]): FamilyGroup[] {
  const groups = new Map<string, FamilyGroup>();
  for (const file of files) {
    const family =
      fontFamilyOfMetadata(file.metadata) ??
      basename(file.path, extname(file.path));
    const key = fontFamilyKey(family);
    const group = groups.get(key) ?? { family, files: [] };
    group.files.push(file);
    groups.set(key, group);
  }
  return [...groups.values()]
    .map((group) => ({
      ...group,
      files: group.files.toSorted((a, b) => styleSortKey(a) - styleSortKey(b)),
    }))
    .sort((a, b) => a.family.localeCompare(b.family));
}

export function AddFontFilesTab({ onAdded }: AddFontTabProps) {
  const entryContext =
    useSnapshot($sandbox).valueOrThrow().vivliostyleConfig.entryContext || '';
  const projectFonts = useProjectFonts().fonts;
  const themeFonts = useThemeFonts();
  const used = useMemo(() => usedFontAssetPaths(projectFonts), [projectFonts]);
  const entries = useFontFiles();
  const [selected, setSelected] = useState(() => new Set<string>());
  const [names, setNames] = useState<Record<string, string>>({});
  const [problems, setProblems] = useState<UploadProblem[]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const ready: ReadyFile[] = [];
  const unreadable: FontFileEntry[] = [];
  const pending: FontFileEntry[] = [];
  for (const entry of entries) {
    const metadata = entry.loaded?.metadata;
    if (!entry.loaded) {
      pending.push(entry);
    } else if (!metadata || metadata instanceof FontFileError) {
      unreadable.push(entry);
    } else {
      let problem: string | undefined;
      try {
        fontAssetUrl({
          assetPath: entry.path,
          stylesheetPath: FONT_STYLESHEET_PATH,
          entryContext,
        });
      } catch (error) {
        if (!(error instanceof FontAssetUrlError)) throw error;
        problem = m.fonts_add_files_outside();
      }
      ready.push({ ...entry, metadata, face: entry.loaded.face, problem });
    }
  }
  const groups = groupByFamily(ready);
  const isSelectable = (file: ReadyFile) =>
    !file.problem && !used.has(file.path);
  const chosen = groups
    .map((group) => ({
      ...group,
      files: group.files.filter(
        (file) => selected.has(file.path) && isSelectable(file),
      ),
      name: (names[group.family] ?? group.family).trim(),
    }))
    .filter((group) => group.files.length > 0);
  const canAdd =
    !busy && chosen.length > 0 && chosen.every((group) => group.name !== '');

  const toggle = (path: string, on: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) {
        next.add(path);
      } else {
        next.delete(path);
      }
      return next;
    });
  };

  const handleUpload = async () => {
    const files = await openFilePicker({
      accept: getMediaAccept('font'),
      multiple: true,
    });
    if (files.length === 0) {
      return;
    }
    setProblems([]);
    const result = await uploadMediaFiles(files);
    setProblems(result.problems);
    setSelected((prev) => {
      const next = new Set(prev);
      for (const path of result.saved) {
        if (categorizeAsset(path) === 'font') {
          next.add(path);
        }
      }
      return next;
    });
  };

  const handleAdd = async () => {
    setBusy(true);
    setFailed(false);
    try {
      // One family at a time, so a failure leaves the families before it added
      for (const group of chosen) {
        await addFontAssets(group.name, group.files);
      }
      onAdded();
    } catch (error) {
      console.error(error);
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-4 pt-2">
      <div className="flex">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleUpload}
        >
          <Upload />
          {m.fonts_add_files_upload_button()}
        </Button>
      </div>
      {problems.length > 0 && (
        <ul
          role="alert"
          className="grid gap-1 rounded-md border border-destructive/50 p-3 text-sm text-destructive"
        >
          {problems.map((problem, i) => (
            <li key={i}>{uploadProblemMessage(problem)}</li>
          ))}
        </ul>
      )}
      {entries.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          {m.fonts_add_files_empty()}
        </p>
      ) : pending.length > 0 ? (
        // Files join and reorder the families as they load, so the list
        // shows once all of them have
        <div className="grid grid-cols-1 gap-3">
          {entries.map((entry) => (
            <div key={entry.path} className="grid gap-2 rounded-md border p-3">
              <Skeleton className="h-4 w-1/3" />
              <Skeleton className="h-6 w-full" />
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {groups.map((group) => {
            const choice = chosen.find((it) => it.family === group.family);
            return (
              <FamilyGroupCard
                key={group.family}
                group={group}
                selected={selected}
                used={used}
                onToggle={toggle}
                name={
                  choice ? (names[group.family] ?? group.family) : undefined
                }
                onRename={(name) =>
                  setNames((prev) => ({ ...prev, [group.family]: name }))
                }
                conflict={
                  choice?.name
                    ? findFamilyConflict(
                        choice.name,
                        { kind: 'asset', path: choice.files[0].path },
                        { projectFonts, themeFonts },
                      )
                    : undefined
                }
                joins={
                  !!choice?.name &&
                  projectFonts.some(
                    (font) =>
                      fontFamilyKey(font.family) ===
                      addedFamilyKey(choice.name),
                  )
                }
              />
            );
          })}
          {unreadable.map((entry) => (
            <p
              key={entry.path}
              className="rounded-md border p-3 text-xs text-destructive"
            >
              {m.fonts_add_files_unreadable({
                filename: basename(entry.path),
              })}
            </p>
          ))}
        </div>
      )}
      {failed && (
        <p role="alert" className="text-sm text-destructive">
          {m.fonts_add_failed()}
        </p>
      )}
      <div className="flex justify-end">
        <Button type="button" disabled={!canAdd} onClick={handleAdd}>
          {m.fonts_add_submit()}
        </Button>
      </div>
    </div>
  );
}

function FamilyGroupCard({
  group,
  selected,
  used,
  onToggle,
  name,
  onRename,
  conflict,
  joins,
}: {
  group: FamilyGroup;
  selected: ReadonlySet<string>;
  used: ReadonlySet<string>;
  onToggle: (path: string, on: boolean) => void;
  /** The name to add the chosen files as; absent while none is chosen. */
  name: string | undefined;
  onRename: (name: string) => void;
  conflict: FamilyConflict<FontProviderId> | undefined;
  /** The project already has faces of the family from the same files. */
  joins: boolean;
}) {
  const nameId = useId();
  return (
    <section className="rounded-md border">
      <h4 className="truncate border-b px-3 py-2 font-medium">
        <FontFileFamilyName
          metadata={group.files[0].metadata}
          fallback={group.family}
        />
      </h4>
      <ul className="divide-y">
        {group.files.map((file) => (
          <FontFileRow
            key={file.path}
            file={file}
            added={used.has(file.path)}
            checked={selected.has(file.path)}
            onCheckedChange={(on) => onToggle(file.path, on)}
          />
        ))}
      </ul>
      {name !== undefined && (
        <div className="grid gap-1.5 border-t bg-muted/40 px-3 py-2">
          <Label htmlFor={nameId} className="text-xs">
            {m.fonts_add_files_family_label()}
          </Label>
          <Input
            id={nameId}
            value={name}
            onChange={(event) => onRename(event.target.value)}
            aria-invalid={name.trim() === ''}
            className="h-8"
          />
          {conflict && <FamilyConflictNotice conflict={conflict} renamable />}
          {!conflict && joins && (
            <p className="text-xs text-muted-foreground">
              {m.fonts_add_files_joins_family({ family: name.trim() })}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

function FontFileRow({
  file,
  added,
  checked,
  onCheckedChange,
}: {
  file: ReadyFile;
  added: boolean;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  const { metadata, face, problem } = file;
  useDocumentFontFace(face);
  const id = useId();
  const style =
    resolveName(metadata.names, NAME_ID.typographicSubfamily, [getLocale()]) ??
    resolveName(metadata.names, NAME_ID.subfamily, [getLocale()]);
  const [sample] = pickFontSamples(metadata.codePoints).toReversed();
  const disabled = added || !!problem;

  return (
    <li className="flex items-start gap-3 px-3 py-2">
      <Checkbox
        id={id}
        className="mt-1"
        checked={added || (checked && !problem)}
        disabled={disabled}
        onCheckedChange={(value) => onCheckedChange(value === true)}
      />
      <label htmlFor={id} className="grid min-w-0 flex-1 gap-0.5">
        <span className="flex flex-wrap items-baseline gap-x-2 text-sm">
          <span className="font-medium">{style}</span>
          <span className="text-xs text-muted-foreground">
            {faceLabel(faceDescriptorsOfMetadata(metadata))}
          </span>
          {added && (
            <span className="rounded bg-muted px-1.5 text-xs text-muted-foreground">
              {m.fonts_add_files_added()}
            </span>
          )}
        </span>
        {face && sample && (
          <span
            className="block truncate text-lg leading-normal"
            style={{ fontFamily: `"${face.family}"` }}
          >
            {sample}
          </span>
        )}
        <span className="truncate text-xs text-muted-foreground">
          {file.path}
        </span>
        {problem && <span className="text-xs text-destructive">{problem}</span>}
      </label>
    </li>
  );
}
