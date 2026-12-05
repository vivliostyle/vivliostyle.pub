import { type Editor, getHTMLFromFragment } from '@tiptap/core';
import { Placeholder, UndoRedo } from '@tiptap/extensions';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { EditorContext, useEditor } from '@tiptap/react';
import { VFM } from '@vivliostyle/vfm';
import DomPurify from 'dompurify';
import parseHtml, {
  domToReact,
  Element as ElementNode,
  type HTMLReactParserOptions,
} from 'html-react-parser';
import {
  createContext,
  isValidElement,
  type JSX,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import {
  CodeHighlighting,
  getMarkdown,
  MathTypesetting,
  PubExtensions,
  setMarkdownBaseline,
} from '@v/tiptap-extensions';
import { cn } from '@v/ui/lib/utils';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@v/ui/tabs';
import CodeEditor from '../../../../components/code-editor';
import { ImageToolbar } from '../../../../components/content-editor/image-toolbar';
import { SelectionToolbar } from '../../../../components/content-editor/selection-toolbar';
import { TriggerMenu } from '../../../../components/content-editor/trigger-menu';
import {
  EditArea,
  EditorStyleContainer,
} from '../../../../components/content-editor/view';
import { workerHighlighter } from '../../../../libs/editor/code-highlighter';
import { createObjectUrlImageSaver } from '../../../../libs/editor/image-saver';
import { insertImageFiles } from '../../../../libs/editor/insert-image';
import { temmlTypesetter } from '../../../../libs/editor/math-typesetter';
import { createEditorMenuExtensions } from '../../../../libs/editor/menu/extensions';

type AstTabType = 'tree' | 'html' | 'json';

export interface AstViewerContext {
  markdown: string;
  css: string;
  selectingAstTab: AstTabType;
  editorDoc?: ProseMirrorNode;
  onMarkdownChange?: (markdown: string) => void;
  onCssChange?: (css: string) => void;
  onSelectingAstTabChange?: (tab: AstTabType) => void;
  onEditorDocChange?: (editorDoc: ProseMirrorNode) => void;
  /**
   * Panes hand over a function that publishes their pending change at once,
   * for readers that cannot wait for it.
   */
  registerFlush?: (flush: () => void) => () => void;
}

export const defaultAstViewerContext: AstViewerContext = {
  markdown: '',
  css: `:root {
  --vs-font-family: var(--font-sans);
  --vs--monospace-font-family: var(--font-mono);
}
img, video {
  max-width: 100%;
}\n`,
  selectingAstTab: 'tree',
};

export const AstViewerContext = createContext<AstViewerContext>(
  defaultAstViewerContext,
);

const deferMs = 200;

function useDeferredPublish<T>(publish: (value: T) => void) {
  const { registerFlush } = useContext(AstViewerContext);
  const publishRef = useRef(publish);
  publishRef.current = publish;
  const timerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const pendingRef = useRef<{ value: T }>(undefined);

  const cancel = useCallback(() => {
    clearTimeout(timerRef.current);
    pendingRef.current = undefined;
  }, []);
  const flush = useCallback(() => {
    const pending = pendingRef.current;
    cancel();
    if (pending) {
      publishRef.current(pending.value);
    }
  }, [cancel]);
  const schedule = useCallback(
    (value: T) => {
      clearTimeout(timerRef.current);
      pendingRef.current = { value };
      timerRef.current = setTimeout(flush, deferMs);
    },
    [flush],
  );

  useEffect(() => cancel, [cancel]);
  useEffect(() => registerFlush?.(flush), [registerFlush, flush]);

  return { schedule, cancel };
}

export function RichEditorPane() {
  const context = useContext(AstViewerContext);
  const { onMarkdownChange, onEditorDocChange } = context;
  const wrapperRef = useRef<HTMLDivElement>(null);
  const editorMarkdownRef = useRef<string>(undefined);
  const { schedule, cancel } = useDeferredPublish((editor: Editor) => {
    onEditorDocChange?.(editor.state.doc);
    try {
      const markdown = getMarkdown(editor);
      setMarkdownBaseline(editor, markdown);
      editorMarkdownRef.current = markdown;
      onMarkdownChange?.(markdown);
    } catch (error) {
      console.error(error);
    }
  });

  const editor = useEditor({
    extensions: [
      PubExtensions.configure({
        imageSaver: createObjectUrlImageSaver(),
        onFileDrop: (editor, files, pos) => {
          insertImageFiles({ editor, files, pos });
        },
        onFilePaste: (editor, files) => {
          insertImageFiles({ editor, files });
        },
      }),
      MathTypesetting.configure({ typesetter: temmlTypesetter }),
      CodeHighlighting.configure({ highlighter: workerHighlighter }),
      Placeholder.configure({
        placeholder: 'Start typing...',
      }),
      UndoRedo.configure({}),
      ...createEditorMenuExtensions(),
    ],
    onUpdate: useCallback(
      ({ editor }: { editor: Editor }) => schedule(editor),
      [schedule],
    ),
  });

  useEffect(() => {
    if (context.markdown === editorMarkdownRef.current) {
      return;
    }
    editorMarkdownRef.current = context.markdown;
    editor.commands.setMarkdown(context.markdown);
    // The update that `setMarkdown` emits would write the markdown back.
    cancel();
    onEditorDocChange?.(editor.state.doc);
  }, [context.markdown]);

  return (
    <EditorContext.Provider value={{ editor }}>
      <div ref={wrapperRef} className="relative h-full">
        <EditorStyleContainer customCss={context.css}>
          <EditArea />
        </EditorStyleContainer>
        <TriggerMenu />
        <SelectionToolbar containerRef={wrapperRef} />
        <ImageToolbar containerRef={wrapperRef} />
      </div>
    </EditorContext.Provider>
  );
}

function useDeferredCodeEditor(
  published: string,
  publish: ((code: string) => void) | undefined,
) {
  const [content, setContent] = useState(published);
  const sentRef = useRef(published);
  const publishedRef = useRef(published);
  publishedRef.current = published;
  const { schedule, cancel } = useDeferredPublish((code: string) => {
    sentRef.current = code;
    publish?.(code);
  });

  useEffect(() => {
    if (published === sentRef.current) {
      return;
    }
    sentRef.current = published;
    cancel();
    setContent(published);
  }, [published]);

  // CodeEditor also reports the content it is given, once it has applied it.
  const onCodeUpdate = useCallback(
    (code: string) => {
      setContent(code);
      if (code === publishedRef.current) {
        cancel();
      } else {
        schedule(code);
      }
    },
    [schedule, cancel],
  );

  return { content, onCodeUpdate };
}

export function RawEditorPane() {
  const context = useContext(AstViewerContext);
  const { content, onCodeUpdate } = useDeferredCodeEditor(
    context.markdown,
    context.onMarkdownChange,
  );

  return (
    <CodeEditor
      aria-label="Markdown raw editor"
      language="markdown"
      code={content}
      onCodeUpdate={onCodeUpdate}
    />
  );
}

export function CssEditorPane() {
  const context = useContext(AstViewerContext);
  const { content, onCodeUpdate } = useDeferredCodeEditor(
    context.css,
    context.onCssChange,
  );

  return (
    <CodeEditor
      aria-label="CSS editor"
      language="css"
      code={content}
      onCodeUpdate={onCodeUpdate}
    />
  );
}

const processor = VFM({ partial: true });

// The preview and the VFM HTML tab render the same markdown; keep the last
// result so it is converted once per change.
let lastVfmRender: { markdown: string; html: string } | undefined;
function renderVfm(markdown: string): string {
  if (lastVfmRender?.markdown !== markdown) {
    lastVfmRender = {
      markdown,
      html: processor.processSync(markdown).toString(),
    };
  }
  return lastVfmRender.html;
}

export function VfmPreviewPane() {
  const context = useContext(AstViewerContext);
  const html = useMemo(
    () => DomPurify.sanitize(renderVfm(context.markdown)),
    [context.markdown],
  );

  return (
    <EditorStyleContainer customCss={context.css}>
      <div dangerouslySetInnerHTML={{ __html: html }} />
    </EditorStyleContainer>
  );
}

const astTreeOpenDepth = 2;

function AstTreeNode({
  value,
  label,
  depth,
}: {
  value: unknown;
  label?: React.ReactNode;
  depth: number;
}) {
  if (value && typeof value === 'object') {
    return <AstTreeBranch value={value} label={label} depth={depth} />;
  }
  return (
    <>
      {label}
      <AstTreeLeaf value={value} />
    </>
  );
}

function AstTreeBranch({
  value,
  label,
  depth,
}: {
  value: object;
  label?: React.ReactNode;
  depth: number;
}) {
  const [open, setOpen] = useState(depth < astTreeOpenDepth);
  const { type } = value as { type?: unknown };

  return (
    <details
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
      className="group open:details-content:inline"
    >
      <summary className="inline cursor-pointer select-none before:content-['+'] before:text-green-600 before:me-2 [details[open]>&]:before:content-['-'] [details[open]>&]:before:text-red-600">
        {label}
        {typeof type === 'string' && (
          <span className="text-cyan-600">{type}&nbsp;</span>
        )}
        <span className="[details[open]>summary>&]:hidden">
          {Array.isArray(value) ? (
            <span className="text-neutral-400">Array[{value.length}]</span>
          ) : (
            <span className="text-neutral-400">
              {'{ '}
              <span className="italic">{Object.keys(value).join(', ')}</span>
              {' }'}
            </span>
          )}
          &nbsp;
        </span>
      </summary>
      {open && <AstTreeChildren value={value} depth={depth + 1} />}
    </details>
  );
}

function AstTreeChildren({ value, depth }: { value: object; depth: number }) {
  if (Array.isArray(value)) {
    return (
      <>
        <span className="text-neutral-400">[</span>
        <ul className="ms-1 ps-5 border-s">
          {value.map((v, i) => (
            <li key={i}>
              <AstTreeNode value={v} depth={depth} />
            </li>
          ))}
        </ul>
        <span className="text-neutral-400">]</span>
      </>
    );
  }
  return (
    <span>
      <span className="text-neutral-400">{'{'}</span>
      <ul className="ms-1 ps-5 border-s">
        {Object.entries(value).map(([k, v]) => (
          <li key={k}>
            <AstTreeNode
              value={v}
              depth={depth}
              label={
                <>
                  <span className="text-amber-700">{k}</span>
                  <span className="text-neutral-400">:&nbsp;</span>
                </>
              }
            />
          </li>
        ))}
      </ul>
      <span className="text-neutral-400">{'}'}</span>
    </span>
  );
}

function AstTreeLeaf({ value }: { value: unknown }) {
  if (value == null) {
    return <span className="text-muted">{`${value}`}</span>;
  }
  return (
    <span
      className={cn(
        typeof value === 'number' ? 'text-blue-600' : 'text-green-600',
      )}
    >
      {JSON.stringify(value)}
    </span>
  );
}

const attributesToNodes = (attributes: Record<string, string>) => {
  const attribs = { ...attributes };
  const frag: React.ReactNode[] = [];
  if (attribs.id) {
    frag.push(
      <span key={'id'} className="text-blue-600">
        #{attribs.id}
      </span>,
    );
    delete attribs.id;
  }
  if (attribs.class) {
    frag.push(
      <span key={'class'} className="text-cyan-600">
        .{attribs.class.split(' ').join('.')}
      </span>,
    );
    delete attribs.class;
  }
  for (const key of Object.keys(attribs)) {
    if (key.startsWith('aria-') || key.startsWith('data-')) {
      continue;
    }
    frag.push(
      <span key={key}>
        [<span className="text-amber-700">{key}</span>=
        <span className="text-green-600">"{attribs[key]}"</span>]
      </span>,
    );
  }
  return frag.length === 0 ? null : (
    <>
      {'{'}
      {frag}
      {'}'}
    </>
  );
};
const htmlTreeParserOptions = {
  transform(reactNode, domNode, index) {
    if (isValidElement(reactNode) && domNode instanceof ElementNode) {
      const attribsNodes = attributesToNodes(domNode.attribs);

      if (['br', 'hr', 'img', 'input', 'meta', 'link'].includes(domNode.name)) {
        return (
          <div key={index} className="text-neutral-400">
            &lt;<span className="text-green-600">{domNode.name}</span>
            &nbsp;/&gt;
            {attribsNodes && <>&nbsp;{attribsNodes}</>}
          </div>
        );
      }
      return (
        <details key={index} open className="group open:details-content:inline">
          <summary className="inline cursor-pointer select-none text-neutral-400">
            &lt;<span className="text-green-600">{domNode.name}</span>
            <span className="[details[open]>summary>&]:hidden">&nbsp;/</span>
            &gt;
            {attribsNodes && <>&nbsp;{attribsNodes}</>}
          </summary>
          <ul className="ms-1 ps-5 border-s">
            {[reactNode].flat().map((n) => (
              <li key={n.key}>{n}</li>
            ))}
          </ul>
          <span className="text-neutral-400">
            &lt;/<span className="text-green-600">{domNode.name}</span>&gt;
          </span>
        </details>
      );
    }
    return reactNode as unknown as JSX.Element;
  },
  replace(domNode) {
    if (domNode instanceof ElementNode) {
      return (
        <div
          data-tag={domNode.name}
          data-attrib={JSON.stringify(domNode.attribs)}
        >
          {domToReact(domNode.children as ElementNode[], htmlTreeParserOptions)}
        </div>
      );
    }
  },
} satisfies HTMLReactParserOptions;

interface AstSource<T> {
  value: T;
  toTree: (value: T) => unknown;
  toHtml: (value: T) => string;
}

function AstTreeTab<T>({ source }: { source: AstSource<T> }) {
  const tree = useMemo(() => source.toTree(source.value), [source]);
  return (
    <code className="text-sm">
      <AstTreeNode value={tree} depth={0} />
    </code>
  );
}

function AstHtmlTab<T>({ source }: { source: AstSource<T> }) {
  const nodes = useMemo(
    () => parseHtml(source.toHtml(source.value), htmlTreeParserOptions),
    [source],
  );
  return <code className="text-sm">{nodes}</code>;
}

function AstJsonTab<T>({ source }: { source: AstSource<T> }) {
  const json = useMemo(
    () => JSON.stringify(source.toTree(source.value), null, 2),
    [source],
  );
  return (
    <pre className="text-xs">
      <code>{json}</code>
    </pre>
  );
}

// Radix mounts only the selected tab's content, so each output is computed
// only while its tab is shown.
function AstTabs<T>({ source }: { source: AstSource<T> | undefined }) {
  const context = useContext(AstViewerContext);

  return (
    <Tabs
      value={context.selectingAstTab}
      onValueChange={(e) => context.onSelectingAstTabChange?.(e as AstTabType)}
      className="w-fit min-w-full"
    >
      <TabsList className="sticky top-0 right-0 self-end">
        <TabsTrigger value="tree">Tree</TabsTrigger>
        <TabsTrigger value="html">HTML</TabsTrigger>
        <TabsTrigger value="json">JSON</TabsTrigger>
      </TabsList>
      <TabsContent value="tree" className="ps-2">
        {source && <AstTreeTab source={source} />}
      </TabsContent>
      <TabsContent value="html" className="ps-2">
        {source && <AstHtmlTab source={source} />}
      </TabsContent>
      <TabsContent value="json" className="ps-2">
        {source && <AstJsonTab source={source} />}
      </TabsContent>
    </Tabs>
  );
}

const docToTree = (doc: ProseMirrorNode) => doc.toJSON();
const docToHtml = (doc: ProseMirrorNode) =>
  getHTMLFromFragment(doc.content, doc.type.schema);

export function TiptapAstViewerPane() {
  const { editorDoc } = useContext(AstViewerContext);
  const source = useMemo(
    () =>
      editorDoc && { value: editorDoc, toTree: docToTree, toHtml: docToHtml },
    [editorDoc],
  );
  return <AstTabs source={source} />;
}

const markdownToTree = (markdown: string) => processor.parse(markdown);

export function VfmAstViewerPane() {
  const { markdown } = useContext(AstViewerContext);
  const source = useMemo(
    () => ({ value: markdown, toTree: markdownToTree, toHtml: renderVfm }),
    [markdown],
  );
  return <AstTabs source={source} />;
}
