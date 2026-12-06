import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  DragOverlay,
  type DragStartEvent,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { restrictToVerticalAxis } from '@dnd-kit/modifiers';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { Link } from '@tanstack/react-router';
import type React from 'react';
import { createContext, useCallback, useContext, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSnapshot } from 'valtio';

import { Button } from '@v/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@v/ui/dropdown';
import {
  BookOpen,
  ChevronDown,
  CirclePlus,
  Code,
  FilePlus,
  FolderOpen,
  ImageIcon,
  LogIn,
  MoreHorizontal,
  Palette,
  Printer,
  Trash2,
  Type,
  UserRound,
} from '@v/ui/icon';
import { cn } from '@v/ui/lib/utils';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubItem,
  SidebarSeparator,
} from '@v/ui/sidebar';
import VivliostyleLogo from '../assets/vivliostyle-logo.svg';
import { m } from '../generated/paraglide/messages';
import { getLocale, locales, setLocale } from '../generated/paraglide/runtime';
import type { ExternalStylesheetFonts } from '../libs/fonts/external-stylesheets';
import {
  $content,
  $extensions,
  $project,
  $projects,
  $session,
  $ui,
} from '../stores/accessors';
import { deleteCloudProject } from '../stores/actions/cloud-project';
import {
  createContentFile,
  deleteContentFile,
  moveContentFileInReadingOrder,
} from '../stores/actions/content-file';
import {
  exportEpub,
  exportProjectZip,
  exportWebPub,
} from '../stores/actions/export-project';
import { deleteLocalProject } from '../stores/actions/local-project';
import { printPdf } from '../stores/actions/print-pdf';
import { openProjectsModal } from '../stores/actions/ui';
import type { FontProviderId } from '../stores/font-providers';
import type {
  ContentId,
  HierarchicalReadingOrder,
} from '../stores/proxies/content';
import { resolvePanePresentation } from '../stores/proxies/extension';
import { EpubExternalFontsDialog } from './epub-external-fonts-dialog';

const DraggingContentContext = createContext<ContentId | null>(null);

function AddNewFileButton({ children }: React.PropsWithChildren) {
  return (
    <SidebarMenuButton
      onClick={() => createContentFile({ format: 'markdown' })}
    >
      {children}
    </SidebarMenuButton>
  );
}

function ApplicationDropdownMenu({ children }: React.PropsWithChildren) {
  const project = useSnapshot($project).value();
  const [epubNotice, setEpubNotice] = useState({
    open: false,
    stylesheets: [] as ExternalStylesheetFonts<FontProviderId>[],
  });
  const onExportEpub = async () => {
    const { externalStylesheets } = await exportEpub();
    if (externalStylesheets.length > 0) {
      setEpubNotice({ open: true, stylesheets: externalStylesheets });
    }
  };
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
        <DropdownMenuContent side="right" align="start">
          <DropdownMenuItem onClick={openProjectsModal}>
            <FolderOpen />
            <span>{m.side_menu_open_project()}</span>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link to="/new-project">
              <FilePlus />
              <span>{m.side_menu_new_project()}</span>
            </Link>
          </DropdownMenuItem>
          {project && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link
                  to="/projects/$projectId/preview"
                  params={{ projectId: project.projectId }}
                >
                  <Printer />
                  <span>{m.side_menu_open_print_preview()}</span>
                </Link>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem inset onClick={printPdf}>
                <span>{m.side_menu_print_pdf()}</span>
              </DropdownMenuItem>
              <DropdownMenuItem inset onClick={onExportEpub}>
                <span>{m.side_menu_export_epub()}</span>
              </DropdownMenuItem>
              <DropdownMenuItem inset onClick={exportWebPub}>
                <span>{m.side_menu_export_web_pub()}</span>
              </DropdownMenuItem>
              <DropdownMenuItem inset onClick={exportProjectZip}>
                <span>{m.side_menu_export_vivliostyle_project()}</span>
              </DropdownMenuItem>
            </>
          )}
          <LanguageMenuSection />
          <DropdownMenuSeparator />
          <DropdownMenuLabel
            inset
            className={cn('text-xs text-muted-foreground my-1')}
          >
            <p>{m.app_name()}</p>
          </DropdownMenuLabel>
        </DropdownMenuContent>
      </DropdownMenu>
      <EpubExternalFontsDialog
        {...epubNotice}
        onOpenChange={(open) => setEpubNotice((it) => ({ ...it, open }))}
      />
    </>
  );
}

function LanguageMenuSection() {
  const activeLocale = getLocale();
  return (
    <>
      <DropdownMenuSeparator />
      <DropdownMenuLabel inset className={cn('text-xs text-muted-foreground')}>
        {m.language_menu_label()}
      </DropdownMenuLabel>
      {locales.map((locale) => {
        const label =
          new Intl.DisplayNames([locale], { type: 'language' }).of(locale) ??
          locale;
        return (
          <DropdownMenuItem
            key={locale}
            inset
            aria-current={locale === activeLocale}
            className={cn(
              'capitalize',
              locale === activeLocale && 'font-semibold',
            )}
            onClick={() => {
              if (locale !== activeLocale) {
                setLocale(locale);
              }
            }}
          >
            <span>{label}</span>
          </DropdownMenuItem>
        );
      })}
    </>
  );
}

function ProjectDropdownMenu({ children }: React.PropsWithChildren) {
  const projectSnap = useSnapshot($project).valueOrThrow();
  const projectsSnap = useSnapshot($projects);
  const entry = projectsSnap.entries[projectSnap.projectId];
  const title = projectSnap.bibliography.title || m.common_untitled();

  const onDelete = async () => {
    if (!entry) return;
    if (!window.confirm(m.side_menu_delete_project_confirm({ title }))) {
      return;
    }
    try {
      if (entry.source === 'remote') {
        await deleteCloudProject(projectSnap.projectId);
      } else {
        await deleteLocalProject(projectSnap.projectId);
      }
    } catch {
      window.alert(m.side_menu_delete_project_error());
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent side="right" align="start">
        <DropdownMenuLabel
          inset
          className={cn('text-xs text-muted-foreground max-w-120 truncate')}
        >
          {title || m.common_untitled()}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link
            to="/projects/$projectId/bibliography"
            params={{ projectId: projectSnap.projectId }}
          >
            <BookOpen />
            <span>{m.side_menu_title_and_metadata()}</span>
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link
            to="/projects/$projectId/media"
            params={{ projectId: projectSnap.projectId }}
          >
            <ImageIcon />
            <span>{m.side_menu_media()}</span>
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link
            to="/projects/$projectId/fonts"
            params={{ projectId: projectSnap.projectId }}
          >
            <Type />
            <span>{m.side_menu_fonts()}</span>
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link
            to="/projects/$projectId/theme"
            params={{ projectId: projectSnap.projectId }}
          >
            <Palette />
            <span>{m.side_menu_theme()}</span>
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link
            to="/projects/$projectId/custom-css"
            params={{ projectId: projectSnap.projectId }}
          >
            <Code />
            <span>{m.side_menu_edit_custom_css()}</span>
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          disabled={!entry}
          onClick={onDelete}
        >
          <Trash2 />
          <span>{m.side_menu_delete_project()}</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function TopMenuSection() {
  const project = useSnapshot($project).value();
  return (
    <SidebarMenu>
      <div className={cn('flex items-center gap-1.5')}>
        <ApplicationDropdownMenu>
          <Button
            variant="ghost"
            className={cn('h-10 px-1.5 gap-1 shrink-0')}
            aria-label={m.side_menu_open_workspace_aria()}
          >
            <img src={VivliostyleLogo} alt="" className="size-6" />
            <ChevronDown className="size-3 opacity-60" aria-hidden />
          </Button>
        </ApplicationDropdownMenu>
        {project && (
          <ProjectDropdownMenu>
            <SidebarMenuButton
              tooltip={m.side_menu_open_project_menu_tooltip()}
              className={cn(
                'font-semibold px-1.5 min-w-0 py-1.5',
                !project.bibliography.title && 'text-muted-foreground',
              )}
            >
              <span className="min-w-0 flex-1 line-clamp-2 wrap-break-word">
                {project.bibliography.title || m.common_untitled()}
              </span>
              <ChevronDown className="size-3 shrink-0 opacity-60" aria-hidden />
            </SidebarMenuButton>
          </ProjectDropdownMenu>
        )}
      </div>
    </SidebarMenu>
  );
}

function AccountMenuSection() {
  const sessionSnap = useSnapshot($session);
  // Without the account extension active there's no pane to open; this also
  // re-renders the section as it activates/deactivates.
  const account = useSnapshot($extensions).account;
  if (!account) {
    return null;
  }
  const authed =
    sessionSnap.status === 'authenticated' && sessionSnap.user !== null;
  const inner = (
    <>
      {authed ? <UserRound /> : <LogIn />}
      <span className="truncate">
        {authed ? sessionSnap.user?.username : m.side_menu_sign_in_label()}
      </span>
    </>
  );
  const tooltip = authed
    ? m.side_menu_account_tooltip()
    : m.side_menu_sign_in_tooltip();

  // Honor the account pane's declared presentation: open it as a dedicated
  // modal over the current view, or navigate to its permalink as a full pane.
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        {resolvePanePresentation(account.id, '.') === 'modal' ? (
          <SidebarMenuButton
            tooltip={tooltip}
            onClick={() => {
              $ui.openModal({
                type: 'extension',
                extensionId: account.id,
                panePath: '.',
              });
            }}
          >
            {inner}
          </SidebarMenuButton>
        ) : (
          <SidebarMenuButton asChild tooltip={tooltip}>
            <Link to="/account">{inner}</Link>
          </SidebarMenuButton>
        )}
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

function ContentMenuSection() {
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <AddNewFileButton>
          <CirclePlus />
          {m.side_menu_add_new_file()}
        </AddNewFileButton>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

function FileDropdownMenu({
  contentId,
  children,
}: React.PropsWithChildren<{ contentId: ContentId }>) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent side="right" align="start">
        <DropdownMenuItem
          variant="destructive"
          onClick={() => {
            deleteContentFile({ contentId });
          }}
        >
          <span>{m.side_menu_delete_file()}</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function FileTreeItem({
  item,
  name,
  children,
  className,
  ...other
}: React.PropsWithChildren<
  React.ComponentProps<'li'> & {
    item: ContentId | HierarchicalReadingOrder;
    name: string;
  }
>) {
  const projectSnap = useSnapshot($project).valueOrThrow();
  const content = useSnapshot($content).valueOrThrow();
  const draggingContentId = useContext(DraggingContentContext);
  const sortable = typeof item === 'string' && useSortable({ id: item });

  const file = typeof item === 'string' ? content.files.get(item) : undefined;

  const Item = name === '.' ? SidebarMenuItem : SidebarMenuSubItem;

  return (
    <Item
      className="group/file-tree-item touch-manipulation"
      {...(sortable
        ? {
            ref: sortable.setNodeRef,
            style: {
              transform: sortable.transform
                ? `translate3d(${sortable.transform.x}px, ${sortable.transform.y}px, 0)`
                : undefined,
              transition: sortable.transition,
              opacity: draggingContentId === item ? 0 : 1,
            },
            ...sortable.attributes,
            ...sortable.listeners,
          }
        : {})}
      {...other}
    >
      <SidebarMenuButton
        size="sm"
        variant={typeof item === 'string' ? 'default' : 'heading'}
        asChild
      >
        {file ? (
          <Link
            to="/projects/$projectId/edit/$"
            params={{
              projectId: projectSnap.projectId,
              _splat: file.filename,
            }}
            replace
          >
            <span className={cn(!file?.summary && 'text-muted-foreground')}>
              {file?.summary || m.side_menu_empty_file()}
            </span>
          </Link>
        ) : (
          <span>{name}</span>
        )}
      </SidebarMenuButton>
      {typeof item === 'string' && (
        <FileDropdownMenu contentId={item}>
          <SidebarMenuAction className="opacity-0 group-hover/file-tree-item:opacity-100 group-has-[*:focus]/file-tree-item:opacity-100 data-[state=open]:opacity-100">
            <MoreHorizontal aria-label={m.side_menu_open_file_menu_aria()} />
          </SidebarMenuAction>
        </FileDropdownMenu>
      )}
      {children}
    </Item>
  );
}

function FileTreeDraggingItem() {
  const draggingContentId = useContext(DraggingContentContext);
  const content = useSnapshot($content).valueOrThrow();
  const file = draggingContentId && content.files.get(draggingContentId);

  if (!file) {
    return null;
  }
  return (
    <SidebarMenuItem>
      <div className="opacity-80 flex w-full items-center gap-2 overflow-hidden rounded-md px-2 text-left bg-sidebar-accent text-sidebar-accent-foreground [&>span:last-child]:truncate text-sm min-h-7">
        <span className={cn(!file?.summary && 'text-muted-foreground')}>
          {file?.summary || m.side_menu_empty_file()}
        </span>
      </div>
    </SidebarMenuItem>
  );
}

function FileTreeGroup({ tree }: { tree: HierarchicalReadingOrder }) {
  const [name, ...items] = tree;

  const children = items.map((item) => {
    if (item.length < 2) {
      return null;
    }
    const hasChildren = Array.isArray(item[1]);
    return (
      <FileTreeItem
        key={item[0]}
        name={item[0]}
        item={item[1] as ContentId | HierarchicalReadingOrder}
      >
        {hasChildren && (
          <FileTreeGroup tree={item as HierarchicalReadingOrder} />
        )}
      </FileTreeItem>
    );
  });

  return name === '.' ? (
    <SidebarMenu>{children}</SidebarMenu>
  ) : (
    <SidebarMenuSub size="sm">{children}</SidebarMenuSub>
  );
}

function FileTree() {
  const content = useSnapshot($content).valueOrThrow();
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 250, tolerance: 5 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const [draggingContentId, setDraggingContentId] = useState<ContentId | null>(
    null,
  );
  const onDragStart = useCallback(({ active }: DragStartEvent) => {
    setDraggingContentId(active.id as ContentId);
  }, []);
  const onDragEnd = useCallback(({ active, over }: DragEndEvent) => {
    setDraggingContentId(null);
    if (over && active.id !== over.id) {
      moveContentFileInReadingOrder({
        fromContentId: [active.id as ContentId],
        toContentId: over.id as ContentId,
        fromDepth: 0,
        toDepth: 0,
      });
    }
  }, []);
  const onDragCancel = useCallback(() => {
    setDraggingContentId(null);
  }, []);

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      modifiers={[restrictToVerticalAxis]}
      {...{ onDragStart, onDragEnd, onDragCancel }}
    >
      <DraggingContentContext.Provider value={draggingContentId}>
        <SortableContext
          items={[...content.readingOrder]}
          strategy={verticalListSortingStrategy}
        >
          <FileTreeGroup
            tree={content.hierarchicalReadingOrder as HierarchicalReadingOrder}
          />
        </SortableContext>
        {createPortal(
          <DragOverlay dropAnimation={null}>
            {draggingContentId && <FileTreeDraggingItem />}
          </DragOverlay>,
          document.body,
        )}
      </DraggingContentContext.Provider>
    </DndContext>
  );
}

export function SideMenu() {
  const projects = useSnapshot($projects);

  return (
    <Sidebar>
      <SidebarHeader>
        <TopMenuSection />
      </SidebarHeader>
      <SidebarSeparator />
      {projects.currentProjectId ? (
        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupContent>
              <ContentMenuSection />
            </SidebarGroupContent>
          </SidebarGroup>
          <SidebarGroup>
            <SidebarGroupContent>
              <FileTree />
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>
      ) : (
        // Empty spacer so the footer stays pinned to the bottom of the
        // sidebar even when no project is selected (SidebarContent is
        // flex-1; without it, the footer rides up under the header).
        <SidebarContent />
      )}
      {__CLOUD_ENABLED__ && (
        <>
          <SidebarSeparator />
          <SidebarFooter>
            <AccountMenuSection />
          </SidebarFooter>
        </>
      )}
    </Sidebar>
  );
}
