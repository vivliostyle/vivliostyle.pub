import { join, relative } from 'pathe';
import type React from 'react';
import { use, useMemo, useState } from 'react';
import { useSnapshot } from 'valtio';

import {
  CUSTOM_DRAG_MIME_NAME,
  serializeCustomDragPayload,
} from '@v/tiptap-extensions';
import { Button } from '@v/ui/button';
import { Upload, X } from '@v/ui/icon';
import { m } from '../../generated/paraglide/messages';
import { getMediaAccept, type MediaAsset } from '../../libs/media';
import { openFilePicker } from '../../libs/open-file-picker';
import { $project, $sandbox } from '../../stores/accessors';
import {
  type FontAsset,
  FontSection,
  uploadProblemMessage,
} from './media/font-section';
import { MediaDropZone } from './media/media-drop-zone';
import { type UploadProblem, uploadMediaFiles } from './media/upload-media';
import { createPane, PaneContainer, ScrollOverflow } from './util';

type MediaPaneProperty = object;

declare global {
  interface PanePropertyMap {
    media: MediaPaneProperty;
  }
}

export const Pane = createPane<MediaPaneProperty>({
  title: () => m.media_pane_title(),
  content: (props) => <MediaPane {...props} />,
});

function MediaPane(props: MediaPaneProperty) {
  const [problems, setProblems] = useState<UploadProblem[]>([]);

  const upload = async (files: File[]) => {
    setProblems([]);
    // Appended, so an upload that finishes first keeps its problems in view
    // when another is still running
    const { problems: found } = await uploadMediaFiles(files);
    setProblems((problems) => [...problems, ...found]);
  };

  return (
    <MediaDropZone label={m.media_drop_zone_label()} onFiles={upload}>
      <ScrollOverflow>
        <PaneContainer>
          {problems.length > 0 && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2 rounded-md border border-destructive/50 p-3 text-sm text-destructive"
            >
              <ul className="grid flex-1 gap-1">
                {problems.map((problem, i) => (
                  <li key={i}>{uploadProblemMessage(problem)}</li>
                ))}
              </ul>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-6"
                aria-label={m.media_upload_errors_dismiss_aria()}
                onClick={() => setProblems([])}
              >
                <X />
              </Button>
            </div>
          )}
          <Content {...props} upload={upload} />
        </PaneContainer>
      </ScrollOverflow>
    </MediaDropZone>
  );
}

function Content({
  upload,
}: MediaPaneProperty & { upload: (files: File[]) => Promise<void> }) {
  const projectSnap = useSnapshot($project).valueOrThrow();
  const sandbox = use(projectSnap.sandboxPromise);
  const files = useSnapshot(sandbox.files);

  const images = useMemo(
    () => sandbox.mediaAssets.filter((a) => a.category === 'image'),
    [files],
  );
  const fonts = useMemo(
    (): FontAsset[] =>
      sandbox.mediaAssets
        .filter((asset) => asset.category === 'font')
        .map((asset) => ({ asset, file: files[asset.path] })),
    [files],
  );

  const handleUploadImage = async () => {
    await upload(await openFilePicker({ accept: getMediaAccept('image') }));
  };

  const handleUploadFont = async () => {
    await upload(
      await openFilePicker({ accept: getMediaAccept('font'), multiple: true }),
    );
  };

  return (
    <div className="grid gap-8">
      <div className="grid gap-4">
        <div className="flex justify-between items-center">
          <h3 className="text-l font-bold">{m.media_images_section_title()}</h3>
          <Button type="button" onClick={handleUploadImage}>
            <Upload />
            {m.media_upload_image_button()}
          </Button>
        </div>
        {images.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-8">
            {m.media_empty_state()}
          </p>
        ) : (
          <ul className="grid grid-cols-3 gap-3">
            {images.map((asset) => (
              <MediaCard key={asset.path} asset={asset} />
            ))}
          </ul>
        )}
      </div>
      <FontSection fonts={fonts} onUpload={handleUploadFont} />
    </div>
  );
}

function MediaCard({ asset }: { asset: MediaAsset }) {
  const sandboxSnap = useSnapshot($sandbox).valueOrThrow();
  const entryContext = sandboxSnap.vivliostyleConfig.entryContext || '';

  const handleDragStart = (e: React.DragEvent) => {
    e.dataTransfer.setData(
      CUSTOM_DRAG_MIME_NAME,
      serializeCustomDragPayload({
        type: 'asset',
        path: asset.path,
        category: asset.category,
      }),
    );
    e.dataTransfer.effectAllowed = 'copy';
  };

  return (
    <li
      draggable
      onDragStart={handleDragStart}
      className="cursor-grab rounded-md border bg-card p-2 hover:bg-accent hover:text-accent-foreground active:cursor-grabbing"
    >
      <div className="aspect-square w-full overflow-hidden rounded-sm bg-muted grid place-items-center">
        <img
          src={join('/vivliostyle', relative(entryContext, asset.path))}
          alt=""
          className="h-full w-full object-contain"
          draggable={false}
        />
      </div>
      <p
        className="mt-2 truncate text-xs text-muted-foreground"
        title={asset.filename}
      >
        {asset.filename}
      </p>
    </li>
  );
}
