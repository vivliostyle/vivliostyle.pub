import type React from 'react';
import { Suspense, useEffect, useState } from 'react';
import { useSnapshot } from 'valtio';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@v/ui/dialog';
import { Skeleton } from '@v/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@v/ui/tabs';
import { m } from '../../../generated/paraglide/messages';
import { $ui } from '../../../stores/accessors';
import type { AddFontRequest } from '../../../stores/proxies/ui';
import { AddFontFilesTab } from './add-font-files';
import { AddFontUrlTab } from './add-font-url';

export interface AddFontTabProps {
  /** Font files to choose at first. */
  initialPaths: readonly string[];
  /** Called once the fonts are in the project. */
  onAdded: () => void;
}

export interface AddFontTab {
  id: string;
  label: () => string;
  Content: React.ComponentType<AddFontTabProps>;
}

/** Each place fonts can be added from. */
export const ADD_FONT_TABS: readonly AddFontTab[] = [
  {
    id: 'files',
    label: () => m.fonts_add_tab_files(),
    Content: AddFontFilesTab,
  },
  {
    id: 'url',
    label: () => m.fonts_add_tab_url(),
    Content: AddFontUrlTab,
  },
];

export function AddFontDialog() {
  const pending = useSnapshot($ui).addFontRequest;
  const [state, setState] = useState<AddFontRequest & { open: boolean }>({
    open: false,
    tab: ADD_FONT_TABS[0].id,
    paths: [],
  });
  // Taken once, so that a request made before the pane was shown opens it,
  // and one left behind does not open it again later
  useEffect(() => {
    if (pending) {
      $ui.addFontRequest = null;
      setState({ open: true, tab: pending.tab, paths: [...pending.paths] });
    }
  }, [pending]);
  const tab = ADD_FONT_TABS.some((it) => it.id === state.tab)
    ? state.tab
    : ADD_FONT_TABS[0].id;
  const setOpen = (open: boolean) => setState((prev) => ({ ...prev, open }));

  return (
    <Dialog open={state.open} onOpenChange={setOpen}>
      <DialogContent className="flex max-h-[min(44rem,calc(100dvh-2rem))] flex-col sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{m.fonts_add_dialog_title()}</DialogTitle>
          <DialogDescription>
            {m.fonts_add_dialog_description()}
          </DialogDescription>
        </DialogHeader>
        <Tabs
          value={tab}
          onValueChange={(value) =>
            setState((prev) => ({ ...prev, tab: value }))
          }
          className="min-h-0 flex-1"
        >
          <TabsList>
            {ADD_FONT_TABS.map(({ id, label }) => (
              <TabsTrigger key={id} value={id}>
                {label()}
              </TabsTrigger>
            ))}
          </TabsList>
          {ADD_FONT_TABS.map(({ id, Content }) => (
            <TabsContent
              key={id}
              value={id}
              className="grid min-h-0 grid-cols-1 overflow-y-auto"
            >
              <Suspense fallback={<Skeleton className="h-32 w-full" />}>
                <Content
                  initialPaths={state.paths}
                  onAdded={() => setOpen(false)}
                />
              </Suspense>
            </TabsContent>
          ))}
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
