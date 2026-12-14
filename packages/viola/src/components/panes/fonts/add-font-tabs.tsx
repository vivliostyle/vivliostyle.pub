import type React from 'react';
import { Suspense } from 'react';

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

export function AddFontTabs({ onAdded }: AddFontTabProps) {
  return (
    <Tabs defaultValue={ADD_FONT_TABS[0].id}>
      <div className="sticky top-0 z-10 bg-background pb-2">
        <TabsList>
          {ADD_FONT_TABS.map(({ id, label }) => (
            <TabsTrigger key={id} value={id}>
              {label()}
            </TabsTrigger>
          ))}
        </TabsList>
      </div>
      {ADD_FONT_TABS.map(({ id, Content }) => (
        <TabsContent key={id} value={id} className="grid grid-cols-1">
          <Suspense fallback={<Skeleton className="h-32 w-full" />}>
            <Content onAdded={onAdded} />
          </Suspense>
        </TabsContent>
      ))}
    </Tabs>
  );
}
