import type React from 'react';
import { Suspense } from 'react';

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
import { AddFontFilesTab } from './add-font-files';
import { AddFontUrlTab } from './add-font-url';

export interface AddFontTabProps {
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

export function AddFontDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[min(44rem,calc(100dvh-2rem))] flex-col sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{m.fonts_add_dialog_title()}</DialogTitle>
          <DialogDescription>
            {m.fonts_add_dialog_description()}
          </DialogDescription>
        </DialogHeader>
        <Tabs defaultValue={ADD_FONT_TABS[0].id} className="min-h-0 flex-1">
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
                <Content onAdded={() => onOpenChange(false)} />
              </Suspense>
            </TabsContent>
          ))}
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
