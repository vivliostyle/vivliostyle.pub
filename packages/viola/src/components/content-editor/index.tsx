import { invariant } from 'outvariant';
import { use } from 'react';
import { useSnapshot } from 'valtio';

import { $content, $theme } from '../../stores/accessors';
import type { ContentId } from '../../stores/proxies/content';
import { EditorView } from './editor-view';

export default function ContentEditor({ contentId }: { contentId: ContentId }) {
  const contentSnap = useSnapshot($content).valueOrThrow();
  const themeSnap = useSnapshot($theme).valueOrThrow();
  const file = contentSnap.files.get(contentId);
  invariant(file, `Editor not found for contentId: ${contentId}`);
  const installedTheme =
    themeSnap.installPromise && use(themeSnap.installPromise);

  return (
    <EditorView
      editor={file.editor}
      bundledCss={installedTheme?.bundledCss ?? ''}
      customCss={
        themeSnap.bundledStylesheetCss ??
        themeSnap.stylesheets.map((it) => it.css).join('\n')
      }
    />
  );
}
