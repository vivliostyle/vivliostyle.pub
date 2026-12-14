import type React from 'react';
import { Suspense } from 'react';

import { Skeleton } from '@v/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@v/ui/tabs';
import { m } from '../../../generated/paraglide/messages';
import { fontProviders } from '../../../stores/font-providers';
import { createCatalogTab } from './add-font-catalog';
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
  ...fontProviders
    .filter((provider) => provider.catalogUrl)
    .map(createCatalogTab),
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
    // Each tab scrolls by itself under the tabs, so that a catalog can keep
    // its search above the list it scrolls
    <Tabs defaultValue={ADD_FONT_TABS[0].id} className="h-full min-h-0">
      <div className="pb-2">
        <TabsList>
          {ADD_FONT_TABS.map(({ id, label }) => (
            <TabsTrigger key={id} value={id}>
              {label()}
            </TabsTrigger>
          ))}
        </TabsList>
      </div>
      {ADD_FONT_TABS.map(({ id, Content }) => (
        <TabsContent
          key={id}
          value={id}
          className="-mx-6 flex min-h-0 flex-col overflow-auto overscroll-contain px-6 scrollbar-stable"
        >
          <Suspense fallback={<Skeleton className="h-32 w-full" />}>
            <Content onAdded={onAdded} />
          </Suspense>
        </TabsContent>
      ))}
    </Tabs>
  );
}
