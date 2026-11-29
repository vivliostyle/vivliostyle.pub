import type { Editor } from '@tiptap/core';
import { NodeSelection } from '@tiptap/pm/state';
import { useCurrentEditor } from '@tiptap/react';
import type { RefObject } from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { hasDocumentNotation } from '@v/tiptap-extensions';
import { Button } from '@v/ui/button';
import { Trash2 } from '@v/ui/icon';
import { m } from '../../generated/paraglide/messages';
import { useContainerRelativeRect } from '../../hooks/use-container-relative-rect';
import { useElementWidth } from '../../hooks/use-element-width';
import { openImageAttributesForm } from '../../libs/editor/menu/forms';
import { FittingInput } from './fitting-input';

const IMAGE_TOOLBAR_OFFSET_VAR = '--image-toolbar-offset';
const IMAGE_TOOLBAR_EDGE_MARGIN = 8;

interface ImageState {
  from: number;
  to: number;
  /** A figure, or an image in text. */
  type: 'image' | 'inlineImage';
  alt: string;
  src: string;
}

interface ImageToolbarProps {
  containerRef: RefObject<HTMLDivElement | null>;
}

function getSelectedImage(editor: Editor): ImageState | null {
  const sel = editor.state.selection;
  if (!(sel instanceof NodeSelection)) {
    return null;
  }
  const type = sel.node.type.name;
  if (type !== 'image' && type !== 'inlineImage') {
    return null;
  }
  const { alt, src } = sel.node.attrs;
  return {
    from: sel.from,
    to: sel.to,
    type,
    alt: typeof alt === 'string' ? alt : '',
    src: typeof src === 'string' ? src : '',
  };
}

export function ImageToolbar({ containerRef }: ImageToolbarProps) {
  const { editor } = useCurrentEditor();
  const [state, setState] = useState<ImageState | null>(null);
  const altInputRef = useRef<HTMLInputElement>(null);
  const srcInputRef = useRef<HTMLInputElement>(null);
  const attributesInputRef = useRef<HTMLInputElement>(null);
  const [attributesInvalid, setAttributesInvalid] = useState(false);

  useEffect(() => {
    if (!editor) {
      return;
    }
    const sync = () => {
      const next = getSelectedImage(editor);
      setState((prev) => {
        if (!next) {
          return prev === null ? prev : null;
        }
        // Preserve the same reference while the user keeps the same image
        // selected. We intentionally do NOT track external `alt` changes
        // here, because the Input is uncontrolled and re-rendering it
        // (or replacing its key) mid-typing would interrupt input/IME.
        if (prev && prev.from === next.from && prev.to === next.to) {
          return prev;
        }
        return next;
      });
    };
    editor.on('selectionUpdate', sync);
    editor.on('transaction', sync);
    sync();
    return () => {
      editor.off('selectionUpdate', sync);
      editor.off('transaction', sync);
    };
  }, [editor]);

  // Resolve the actual image DOM node so the shared hook can measure it
  // (and re-measure via ResizeObserver on async image load).
  const imageDom = useMemo(() => {
    if (!editor || !state) return null;
    const dom = editor.view.nodeDOM(state.from);
    return dom instanceof HTMLElement ? dom : null;
  }, [editor, state]);
  const rect = useContainerRelativeRect(containerRef, imageDom);
  const [container, setContainer] = useState<HTMLElement | null>(null);
  useEffect(() => setContainer(containerRef.current), [containerRef]);
  const containerWidth = useElementWidth(container);
  const [toolbar, setToolbar] = useState<HTMLDivElement | null>(null);
  const toolbarWidth = useElementWidth(toolbar);

  const initialAttributes = useMemo(
    () => (editor && state ? openImageAttributesForm(editor).initialText : ''),
    [editor, state],
  );
  useEffect(() => {
    setAttributesInvalid(false);
  }, [state]);

  const handleBlur = useCallback(
    (name: 'alt' | 'src') => {
      const input = name === 'alt' ? altInputRef.current : srcInputRef.current;
      if (!editor || !input || !state) {
        return;
      }
      const { value } = input;
      const current = getSelectedImage(editor);
      if (
        !current ||
        current.from !== state.from ||
        current.to !== state.to ||
        current[name] === value ||
        (name === 'src' && !value)
      ) {
        return;
      }
      editor
        .chain()
        .updateAttributes(current.type, { [name]: value })
        .setNodeSelection(state.from)
        .run();
    },
    [editor, state],
  );

  const handleAttributesBlur = useCallback(() => {
    const input = attributesInputRef.current;
    if (!editor || !input || !state) {
      return;
    }
    const current = getSelectedImage(editor);
    if (!current || current.from !== state.from || current.to !== state.to) {
      return;
    }
    const outcome = openImageAttributesForm(editor).apply({
      text: input.value,
    });
    setAttributesInvalid(typeof outcome !== 'string');
  }, [editor, state]);

  const handleDelete = useCallback(() => {
    if (!editor) {
      return;
    }
    editor.chain().focus().deleteSelection().run();
  }, [editor]);

  if (!editor || !state || !rect) {
    return null;
  }

  // Centred below the image, but kept inside the pane, which a small image
  // near its edge or a narrow pane would push the toolbar out of.
  const maxWidth = containerWidth
    ? Math.max(containerWidth - 2 * IMAGE_TOOLBAR_EDGE_MARGIN, 0)
    : undefined;
  const width = Math.min(toolbarWidth, maxWidth ?? toolbarWidth);
  const left = Math.max(
    IMAGE_TOOLBAR_EDGE_MARGIN,
    Math.min(
      rect.left + (rect.width - width) / 2,
      (containerWidth || Number.POSITIVE_INFINITY) -
        IMAGE_TOOLBAR_EDGE_MARGIN -
        width,
    ),
  );

  return (
    <div
      style={
        {
          position: 'absolute',
          top: rect.top,
          left: rect.left,
          width: rect.width,
          pointerEvents: 'none',
          zIndex: 50,
          [IMAGE_TOOLBAR_OFFSET_VAR]: '4px',
        } as React.CSSProperties
      }
    >
      {/* Spacer matching the image height so the sticky toolbar naturally
          settles at the image's bottom edge. */}
      <div style={{ height: rect.height, pointerEvents: 'none' }} aria-hidden />
      {/* Sticky toolbar sticks to the viewport bottom while the image is
          partially scrolled past, then settles back below the image. */}
      <div
        ref={setToolbar}
        role="toolbar"
        aria-label={m.image_toolbar_aria()}
        style={{
          position: 'sticky',
          bottom: `var(${IMAGE_TOOLBAR_OFFSET_VAR})`,
          marginTop: `var(${IMAGE_TOOLBAR_OFFSET_VAR})`,
          marginLeft: left - rect.left,
          maxWidth,
          pointerEvents: 'auto',
        }}
        className="flex w-max flex-col gap-1 rounded-md border bg-popover p-1 shadow-md"
      >
        <div className="flex flex-wrap items-center gap-1">
          <FittingInput
            key={`alt-${state.from}-${state.to}`}
            ref={altInputRef}
            defaultValue={state.alt}
            onBlur={() => handleBlur('alt')}
            placeholder={
              state.type === 'image'
                ? m.image_toolbar_alt_placeholder()
                : m.image_toolbar_inline_alt_placeholder()
            }
            aria-label={
              state.type === 'image'
                ? m.image_toolbar_alt_aria()
                : m.image_toolbar_inline_alt_aria()
            }
          />
          <FittingInput
            key={`src-${state.from}-${state.to}`}
            ref={srcInputRef}
            defaultValue={state.src}
            onBlur={() => handleBlur('src')}
            placeholder={m.image_toolbar_src_placeholder()}
            aria-label={m.image_toolbar_src_aria()}
          />
          <FittingInput
            key={`attributes-${state.from}-${state.to}`}
            ref={attributesInputRef}
            defaultValue={initialAttributes}
            onBlur={handleAttributesBlur}
            onChange={() => setAttributesInvalid(false)}
            placeholder={m.image_toolbar_attributes_placeholder()}
            className="font-mono"
            aria-label={m.image_toolbar_attributes_aria()}
            title={m.image_toolbar_attributes_hint()}
            aria-invalid={attributesInvalid}
            disabled={!hasDocumentNotation(editor, 'inlineAttributes')}
            spellCheck={false}
            autoComplete="off"
          />
          <Button
            type="button"
            size="icon"
            variant="destructive"
            className="h-7 w-7 shrink-0"
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleDelete}
            aria-label={m.image_toolbar_delete_aria()}
          >
            <Trash2 />
          </Button>
        </div>
        {attributesInvalid && (
          <p role="alert" className="px-1 text-start text-xs text-destructive">
            {m.image_toolbar_attributes_invalid()}
          </p>
        )}
      </div>
    </div>
  );
}
