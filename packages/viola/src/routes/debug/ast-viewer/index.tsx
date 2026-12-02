import { createFileRoute } from '@tanstack/react-router';
import { useContext, useEffect, useState } from 'react';
import * as v from 'valibot';

import { Button } from '@v/ui/button';
import {
  AstViewerContext,
  CssEditorPane,
  defaultAstViewerContext,
  RawEditorPane,
  RichEditorPane,
  TiptapAstViewerPane,
  VfmAstViewerPane,
  VfmPreviewPane,
} from './-components/ast-viewer';
import { decodeSearchText, encodeSearchText } from './-components/search-text';

const RouteSearchSchema = v.object({
  md: v.optional(v.string()),
  css: v.optional(v.string()),
  tab: v.optional(v.picklist(['tree', 'html', 'json'])),
});

export const Route = createFileRoute('/debug/ast-viewer/')({
  component: AstViewerView,
  validateSearch: RouteSearchSchema,
});

function CopyLinkButton() {
  const { markdown, css } = useContext(AstViewerContext);
  const navigate = Route.useNavigate();
  const [status, setStatus] = useState<'copied' | 'failed'>();

  useEffect(() => {
    if (!status) {
      return;
    }
    const timer = setTimeout(() => setStatus(undefined), 2000);
    return () => clearTimeout(timer);
  }, [status]);

  const copyLink = async () => {
    await navigate({
      search: (prev) => ({
        ...prev,
        md: markdown ? encodeSearchText(markdown) : undefined,
        css:
          css === defaultAstViewerContext.css
            ? undefined
            : encodeSearchText(css),
      }),
      replace: true,
    });
    try {
      await navigator.clipboard.writeText(window.location.href);
      setStatus('copied');
    } catch (error) {
      console.error(error);
      setStatus('failed');
    }
  };

  return (
    <Button variant="outline" size="sm" onClick={copyLink}>
      {status === 'copied'
        ? 'Copied'
        : status === 'failed'
          ? 'Copy failed'
          : 'Copy link'}
    </Button>
  );
}

function AstViewerView() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();

  // Writing the document to the URL on every edit is too slow for large
  // documents, so it goes there only when a link is copied.
  const [contextValue, setContextValue] = useState<AstViewerContext>(() => ({
    ...defaultAstViewerContext,
    markdown: (search.md && decodeSearchText(search.md)) ?? '',
    css:
      (search.css && decodeSearchText(search.css)) ??
      defaultAstViewerContext.css,
    selectingAstTab: search.tab ?? defaultAstViewerContext.selectingAstTab,
    onMarkdownChange: (markdown) => {
      setContextValue((prev) => ({ ...prev, markdown }));
    },
    onCssChange: (css) => {
      setContextValue((prev) => ({ ...prev, css }));
    },
    onSelectingAstTabChange: (selectingAstTab) => {
      setContextValue((prev) => ({ ...prev, selectingAstTab }));
      navigate({
        search: (prev) => ({
          ...prev,
          tab:
            selectingAstTab === defaultAstViewerContext.selectingAstTab
              ? undefined
              : selectingAstTab,
        }),
        replace: true,
      });
    },
    onEditorDocChange: (editorDoc) => {
      setContextValue((prev) => ({ ...prev, editorDoc }));
    },
  }));

  return (
    <AstViewerContext.Provider value={contextValue}>
      <div className="grid grid-cols-3 grid-rows-2 divide-x divide-y divide-neutral-300 size-full *:size-full *:overflow-auto *:overscroll-contain *:scrollbar-stable *:scroll-py-4">
        <section>
          <div className="sticky top-0 z-10 flex items-center justify-between bg-background px-6 py-2 border-b border-neutral-300 text-secondary-foreground font-semibold">
            VFM Editor
            <CopyLinkButton />
          </div>
          <RawEditorPane />
        </section>
        <section className="@container flex flex-col">
          <div className="sticky top-0 z-10 bg-background px-6 py-2 border-b border-neutral-300 text-secondary-foreground font-semibold">
            Text Editor
          </div>
          <div className="flex-1">
            <RichEditorPane />
          </div>
        </section>
        <section className="bg-accent">
          <TiptapAstViewerPane />
        </section>
        <section>
          <div className="sticky top-0 z-10 bg-background px-6 py-2 border-b border-neutral-300 text-secondary-foreground font-semibold">
            CSS Editor
          </div>
          <CssEditorPane />
        </section>
        <section className="@container flex flex-col">
          <div className="sticky top-0 z-10 bg-background px-6 py-2 border-b border-neutral-300 text-secondary-foreground font-semibold">
            VFM Preview
          </div>
          <div className="px-[min(6cqw,2rem)] cursor-default select-none">
            <VfmPreviewPane />
          </div>
        </section>
        <section className="bg-accent">
          <VfmAstViewerPane />
        </section>
      </div>
    </AstViewerContext.Provider>
  );
}
