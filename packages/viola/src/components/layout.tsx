import { useRouter, useRouterState } from '@tanstack/react-router';
import { invariant } from 'outvariant';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSnapshot } from 'valtio';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@v/ui/dialog';
import { cn } from '@v/ui/lib/utils';
import { SidebarProvider, SidebarTrigger } from '@v/ui/sidebar';
import { $ui } from '../stores/accessors';
import { closeDedicatedModal } from '../stores/actions/modal';
import type { PaneContent, PaneInit } from '../stores/proxies/ui';
import { Pane, panes } from './pane';
import { PaneContext } from './panes/util';
import { SandboxPortal } from './sandbox-portal';
import { SideMenu } from './side-menu';

const isModalPane = (type: string): type is keyof PanePropertyMap =>
  Object.hasOwn(panes, type) && !!panes[type as keyof PanePropertyMap].modal;

/**
 * Shows the pane the URL names as the dedicated modal. It follows the location
 * once it has loaded, since the pane may need what the page's route opens,
 * such as the project.
 */
function useModalInUrl() {
  const type = useRouterState({
    select: (state) => state.resolvedLocation?.search.modal,
  });
  const openedType = useRef<string>(undefined);
  useEffect(() => {
    if (type && isModalPane(type)) {
      if ($ui.dedicatedModal?.type !== type) {
        $ui.openModal({ type } as PaneInit);
      }
      openedType.current = type;
    } else if (openedType.current) {
      if ($ui.dedicatedModal?.type === openedType.current) {
        $ui.closeModal();
      }
      openedType.current = undefined;
    }
  }, [type]);
}

function DedicatedModal() {
  useModalInUrl();
  const router = useRouter();
  const uiSnap = useSnapshot($ui);
  const [open, setOpen] = useState(false);
  const [modalContent, setModalContent] = useState<PaneContent>();

  useEffect(() => {
    if (uiSnap.dedicatedModal) {
      setModalContent(uiSnap.dedicatedModal);
      setOpen(true);
    } else {
      setOpen(false);
    }
  }, [uiSnap.dedicatedModal]);

  useEffect(
    () =>
      router.subscribe('onBeforeLoad', ({ fromLocation, toLocation }) => {
        if (fromLocation?.pathname !== toLocation.pathname) {
          setOpen(false);
          $ui.closeModal();
        }
      }),
    [router.subscribe],
  );

  const handleOpenChange = useCallback((open: boolean) => {
    if (!open) {
      setOpen(false);
      void closeDedicatedModal();
    }
  }, []);

  const purgeModal = useCallback(() => {
    if (!uiSnap.dedicatedModal) {
      setModalContent(undefined);
    }
  }, [uiSnap.dedicatedModal]);

  if (!modalContent) {
    return null;
  }

  const { type, ...props } = modalContent;
  const pane = panes[type];
  invariant(pane, 'Unknown pane: %s', type);

  type Props = PanePropertyMap[typeof type];
  const Title = pane.title as React.ComponentType<Props>;
  const Description = pane.modal?.description as
    | React.ComponentType<Props>
    | undefined;

  return (
    <PaneContext.Provider
      value={{ ...pane, props, hideTitle: true, inModal: true }}
    >
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent
          className={cn(
            'flex max-h-[min(44rem,calc(100dvh-2rem))] flex-col',
            pane.modal?.className,
          )}
          onAnimationEnd={purgeModal}
          // Radix warns of a dialog with no description unless told so
          {...(Description ? {} : { 'aria-describedby': undefined })}
        >
          <DialogHeader>
            <DialogTitle>
              <Title {...props} />
            </DialogTitle>
            {Description && (
              <DialogDescription>
                <Description {...props} />
              </DialogDescription>
            )}
          </DialogHeader>
          <div className="-mx-6 min-h-0 flex-1 overflow-auto px-6">
            <Pane content={modalContent} />
          </div>
        </DialogContent>
      </Dialog>
    </PaneContext.Provider>
  );
}

export function Layout(_: { children?: React.ReactNode }) {
  const uiSnap = useSnapshot($ui);

  return (
    <SidebarProvider>
      <SideMenu />
      <div className="size-full flex flex-col">
        <main className="relative size-full flex-1">
          <div className="absolute top-0 left-0 z-10 p-2">
            <SidebarTrigger className="size-8 cursor-pointer" />
          </div>
          <div className="isolate size-full grid grid-flow-col auto-cols-fr">
            {uiSnap.tabs.map((tab) => (
              <Pane key={tab.id} content={tab} />
            ))}
          </div>
        </main>
      </div>

      <DedicatedModal />
      <SandboxPortal />
    </SidebarProvider>
  );
}
