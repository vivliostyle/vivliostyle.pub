import { relative } from 'pathe';
import type React from 'react';
import { Suspense, use, useId, useState } from 'react';
import { useSnapshot } from 'valtio';

import { Button } from '@v/ui/button';
import { Trash2, Upload } from '@v/ui/icon';
import { Skeleton } from '@v/ui/skeleton';
import { m } from '../../../generated/paraglide/messages';
import { getLocale } from '../../../generated/paraglide/runtime';
import type { ScriptGroupId } from '../../../libs/fonts/file/coverage';
import type {
  EmbeddingPermission,
  FontMetadata,
} from '../../../libs/fonts/file/metadata';
import { NAME_ID, resolveName } from '../../../libs/fonts/file/names';
import { FontFileError } from '../../../libs/fonts/file/sfnt';
import { pickFontSamples } from '../../../libs/fonts/samples';
import type { MediaAsset } from '../../../libs/media';
import type { SandboxFile } from '../../../libs/sandbox/file';
import { $sandbox } from '../../../stores/accessors';
import { loadFontAsset, useDocumentFontFace } from './font-asset';
import type { UploadProblem } from './upload-media';

const SCRIPT_GROUP_LABELS: Record<ScriptGroupId, () => string> = {
  'basic-latin': () => m.media_font_script_basic_latin(),
  'latin-extended': () => m.media_font_script_latin_extended(),
  greek: () => m.media_font_script_greek(),
  cyrillic: () => m.media_font_script_cyrillic(),
  hebrew: () => m.media_font_script_hebrew(),
  arabic: () => m.media_font_script_arabic(),
  devanagari: () => m.media_font_script_devanagari(),
  thai: () => m.media_font_script_thai(),
  'cjk-punctuation': () => m.media_font_script_cjk_punctuation(),
  kana: () => m.media_font_script_kana(),
  kanji: () => m.media_font_script_kanji(),
  hangul: () => m.media_font_script_hangul(),
};

const EMBEDDING_LABELS: Record<EmbeddingPermission, () => string> = {
  installable: () => m.media_font_embedding_installable(),
  restricted: () => m.media_font_embedding_restricted(),
  'preview-and-print': () => m.media_font_embedding_preview_and_print(),
  editable: () => m.media_font_embedding_editable(),
};

export function uploadProblemMessage({ filename, reason }: UploadProblem) {
  switch (reason) {
    case 'collection':
      return m.media_font_error_collection({ filename });
    case 'not-a-font':
      return m.media_font_error_not_a_font({ filename });
    case 'malformed':
      return m.media_font_error_malformed({ filename });
    case 'unsupported':
      return m.media_upload_error_unsupported({ filename });
  }
}

function formatFileSize(bytes: number, locale: string) {
  const [value, unit] =
    bytes >= 1000 * 1000
      ? [bytes / (1000 * 1000), 'megabyte']
      : bytes >= 1000
        ? [bytes / 1000, 'kilobyte']
        : [bytes, 'byte'];
  return new Intl.NumberFormat(locale, {
    style: 'unit',
    unit,
    maximumFractionDigits: 1,
  }).format(value);
}

function safeUrl(url: string | undefined) {
  if (!url) return undefined;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:'
      ? parsed.href
      : undefined;
  } catch {
    return undefined;
  }
}

export interface FontAsset {
  asset: MediaAsset;
  file: SandboxFile;
}

export function FontSection({
  fonts,
  onUpload,
}: {
  fonts: readonly FontAsset[];
  onUpload: () => void;
}) {
  const [selectedPath, setSelectedPath] = useState<string | null>(null);

  return (
    <div className="grid gap-4">
      <div className="flex justify-between items-center">
        <h3 className="text-l font-bold">{m.media_fonts_section_title()}</h3>
        <Button type="button" onClick={onUpload}>
          <Upload />
          {m.media_upload_font_button()}
        </Button>
      </div>
      {fonts.length === 0 ? (
        <p className="text-sm text-muted-foreground text-center py-8">
          {m.media_fonts_empty_state()}
        </p>
      ) : (
        <ul className="grid gap-2">
          {fonts.map(({ asset, file }) => (
            <li key={asset.path} className="rounded-md border bg-card">
              <Suspense fallback={<FontCardSkeleton asset={asset} />}>
                <FontCard
                  asset={asset}
                  file={file}
                  selected={selectedPath === asset.path}
                  onToggle={() =>
                    setSelectedPath((path) =>
                      path === asset.path ? null : asset.path,
                    )
                  }
                />
              </Suspense>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function FontCardSkeleton({ asset }: { asset: MediaAsset }) {
  return (
    <div className="grid gap-2 p-3">
      <Skeleton className="h-4 w-1/3" />
      <Skeleton className="h-7 w-full" />
      <p className="truncate text-xs text-muted-foreground">{asset.filename}</p>
    </div>
  );
}

function FontCard({
  asset,
  file,
  selected,
  onToggle,
}: {
  asset: MediaAsset;
  file: SandboxFile;
  selected: boolean;
  onToggle: () => void;
}) {
  const { metadata, face } = use(loadFontAsset(file));
  useDocumentFontFace(face);
  const detailsId = useId();
  const sandboxSnap = useSnapshot($sandbox).valueOrThrow();
  const entryContext = sandboxSnap.vivliostyleConfig.entryContext || '';
  const languages = [getLocale()];

  const error = metadata instanceof FontFileError ? metadata : undefined;
  const info = metadata instanceof FontFileError ? undefined : metadata;
  const names = info?.names ?? [];
  const family =
    resolveName(names, NAME_ID.typographicFamily, languages) ??
    resolveName(names, NAME_ID.family, languages);
  const style =
    resolveName(names, NAME_ID.typographicSubfamily, languages) ??
    resolveName(names, NAME_ID.subfamily, languages);
  const samples = info ? pickFontSamples(info.codePoints) : [];

  const handleDelete = () => {
    if (
      !window.confirm(m.media_font_delete_confirm({ filename: asset.filename }))
    ) {
      return;
    }
    $sandbox.valueOrThrow().deleteMediaAsset(asset.path);
  };

  return (
    <>
      <button
        type="button"
        aria-expanded={selected}
        aria-controls={detailsId}
        onClick={onToggle}
        className="grid w-full gap-1 rounded-md p-3 text-start hover:bg-accent hover:text-accent-foreground"
      >
        <span className="flex items-baseline gap-2">
          <span className="truncate font-medium">
            {family ?? asset.filename}
          </span>
          {style && (
            <span className="shrink-0 text-xs text-muted-foreground">
              {style}
            </span>
          )}
        </span>
        {face ? (
          samples.map((sample) => (
            <span
              key={sample}
              className="block truncate text-xl leading-normal"
              style={{ fontFamily: `"${face.family}"` }}
            >
              {sample}
            </span>
          ))
        ) : (
          <span className="text-xs text-destructive">
            {m.media_font_sample_unavailable()}
          </span>
        )}
        <span className="truncate text-xs text-muted-foreground">
          {relative(entryContext, asset.path)}
        </span>
      </button>
      {selected && (
        <div id={detailsId} className="grid gap-3 border-t p-3">
          {info && <FontDetails metadata={info} languages={languages} />}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {uploadProblemMessage({
                filename: asset.filename,
                reason: error.reason,
              })}
            </p>
          )}
          <div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleDelete}
            >
              <Trash2 />
              {m.media_font_delete_button()}
            </Button>
          </div>
        </div>
      )}
    </>
  );
}

function FontDetails({
  metadata,
  languages,
}: {
  metadata: FontMetadata;
  languages: string[];
}) {
  const locale = getLocale();
  const number = new Intl.NumberFormat(locale);
  const name = (id: number) => resolveName(metadata.names, id, languages);
  const licenseUrl = safeUrl(name(NAME_ID.licenseUrl));
  const outlines =
    metadata.outlines === 'cff'
      ? m.media_font_outlines_cff()
      : m.media_font_outlines_truetype();

  const rows: [label: string, value: React.ReactNode][] = [
    [
      m.media_font_family_label(),
      name(NAME_ID.typographicFamily) ?? name(NAME_ID.family),
    ],
    [
      m.media_font_style_label(),
      name(NAME_ID.typographicSubfamily) ?? name(NAME_ID.subfamily),
    ],
    [m.media_font_full_name_label(), name(NAME_ID.fullName)],
    [m.media_font_postscript_name_label(), name(NAME_ID.postScriptName)],
    [m.media_font_version_label(), name(NAME_ID.version)],
    [m.media_font_copyright_label(), name(NAME_ID.copyright)],
    [
      m.media_font_license_label(),
      (name(NAME_ID.license) || licenseUrl) && (
        <>
          {name(NAME_ID.license) && (
            <span className="block whitespace-pre-line line-clamp-6">
              {name(NAME_ID.license)}
            </span>
          )}
          {licenseUrl && (
            <a
              href={licenseUrl}
              target="_blank"
              rel="noreferrer"
              className="break-all text-primary underline-offset-4 hover:underline"
            >
              {licenseUrl}
            </a>
          )}
        </>
      ),
    ],
    [
      m.media_font_weight_label(),
      metadata.weight !== undefined ? String(metadata.weight) : undefined,
    ],
    [
      m.media_font_axes_label(),
      metadata.axes.length > 0 && (
        <ul>
          {metadata.axes.map((axis) => (
            <li key={axis.tag}>
              {resolveName(metadata.names, axis.nameId, languages) ?? axis.tag}{' '}
              <code className="text-xs">{axis.tag}</code>{' '}
              {m.media_font_axis_range({
                min: number.format(axis.min),
                max: number.format(axis.max),
                default: number.format(axis.default),
              })}
            </li>
          ))}
        </ul>
      ),
    ],
    [
      m.media_font_glyph_count_label(),
      metadata.glyphCount !== undefined
        ? number.format(metadata.glyphCount)
        : undefined,
    ],
    [
      m.media_font_coverage_label(),
      metadata.coverage.length > 0 && (
        <ul>
          {metadata.coverage.map(({ id, covered, total }) => (
            <li key={id}>
              {SCRIPT_GROUP_LABELS[id]()}{' '}
              <span className="text-muted-foreground">
                {m.media_font_coverage_value({
                  covered: number.format(covered),
                  total: number.format(total),
                  // Floored so only full coverage reads 100%, but never
                  // 0% for a group the font has characters of
                  percent: number.format(
                    Math.max(1, Math.floor((covered / total) * 100)),
                  ),
                })}
              </span>
            </li>
          ))}
        </ul>
      ),
    ],
    [
      m.media_font_embedding_label(),
      metadata.embedding && (
        <>
          {EMBEDDING_LABELS[metadata.embedding.permission]()}
          {metadata.embedding.noSubsetting && (
            <span className="block">
              {m.media_font_embedding_no_subsetting()}
            </span>
          )}
          {metadata.embedding.bitmapOnly && (
            <span className="block">
              {m.media_font_embedding_bitmap_only()}
            </span>
          )}
        </>
      ),
    ],
    [
      m.media_font_format_label(),
      `${metadata.format.toUpperCase()} · ${outlines} · ${formatFileSize(metadata.fileSize, locale)}`,
    ],
  ];

  return (
    <dl className="grid grid-cols-[minmax(0,8rem)_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm">
      {rows
        .filter(([, value]) => value)
        .map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="break-words">{value}</dd>
          </div>
        ))}
    </dl>
  );
}
