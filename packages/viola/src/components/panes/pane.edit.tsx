import { lazy, Suspense } from 'react';
import { useSnapshot } from 'valtio';

import { Button } from '@v/ui/button';
import { Code, Loader2, Type, X } from '@v/ui/icon';
import { m } from '../../generated/paraglide/messages';
import { getLocale } from '../../generated/paraglide/runtime';
import { usePaneViewInUrl } from '../../hooks/use-pane-view';
import { formatFileSize } from '../../libs/media';
import { $content, $ui } from '../../stores/accessors';
import type { ContentId } from '../../stores/proxies/content';
import type { PaneId } from '../../stores/proxies/ui';
import { type EditorMode, editPaneViewDefinition } from './edit-view';
import { createPane, ScrollOverflow } from './util';

type EditPaneProperty = { contentId: ContentId; mode?: EditorMode };

declare global {
  interface PanePropertyMap {
    edit: EditPaneProperty;
  }
}

export const Pane = createPane<EditPaneProperty>({
  title: Title,
  content: (props) => (
    <ScrollOverflow>
      <div className="sticky top-0 z-10 bg-background">
        <ModeToggle {...props} />
        {/* Media is dropped anywhere in the document, so the notice must stay
            in view however far the pane is scrolled */}
        <RejectedMedia {...props} />
      </div>
      <SaveFailure {...props} />
      <Suspense
        fallback={
          <div className="grid size-full place-items-center">
            <Loader2 className="animate-spin size-12 text-gray-300" />
          </div>
        }
      >
        <Content {...props} />
      </Suspense>
    </ScrollOverflow>
  ),
});

const ContentEditor = lazy(() => import('../content-editor'));
const SourceEditor = lazy(() => import('../source-editor'));

function Title({ contentId }: EditPaneProperty) {
  const content = useSnapshot($content).value();
  const file = content?.files.get(contentId);
  return file
    ? m.edit_pane_title_with_file({ filename: file.filename })
    : m.edit_pane_title();
}

function ModeToggle({
  id,
  mode = 'visual',
}: EditPaneProperty & { id?: PaneId }) {
  usePaneViewInUrl({
    from: '/(main)/_layout/projects/$projectId/edit/$',
    definition: editPaneViewDefinition,
    state: { mode },
    onExternalChange: (view) => {
      if (id) {
        $ui.setEditMode(id, view.mode);
      }
    },
  });
  const isSource = mode === 'source';
  return (
    <div className="flex justify-end p-2">
      <Button
        variant="ghost"
        size="sm"
        onClick={() =>
          id && $ui.setEditMode(id, isSource ? 'visual' : 'source')
        }
      >
        {isSource ? <Type /> : <Code />}
        {isSource ? m.edit_mode_visual() : m.edit_mode_source()}
      </Button>
    </div>
  );
}

function SaveFailure({ contentId }: EditPaneProperty) {
  const content = useSnapshot($content).value();
  if (!content?.files.get(contentId)?.saveFailed) {
    return null;
  }
  return (
    <p
      role="alert"
      className="mx-2 mb-2 rounded-md border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm text-destructive"
    >
      {m.edit_save_failed()}
    </p>
  );
}

function RejectedMedia({ contentId }: EditPaneProperty) {
  const content = useSnapshot($content).value();
  const rejected = content?.files.get(contentId)?.rejectedMedia;
  if (!rejected?.length) {
    return null;
  }
  const dismiss = () => {
    const file = $content.value()?.files.get(contentId);
    if (file) {
      file.rejectedMedia = undefined;
    }
  };
  return (
    <div
      role="alert"
      className="mx-2 mb-2 flex items-start gap-2 rounded-md border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm text-destructive"
    >
      <ul className="grid flex-1 gap-1">
        {rejected.map(({ filename, limit }, i) => (
          <li key={i}>
            {m.edit_image_error_too_large({
              filename,
              limit: formatFileSize(limit, getLocale()),
            })}
          </li>
        ))}
      </ul>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-6"
        aria-label={m.edit_image_errors_dismiss_aria()}
        onClick={dismiss}
      >
        <X />
      </Button>
    </div>
  );
}

function Content({ contentId, mode = 'visual' }: EditPaneProperty) {
  return mode === 'source' ? (
    <SourceEditor contentId={contentId} />
  ) : (
    <ContentEditor contentId={contentId} />
  );
}
