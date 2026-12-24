import { useMolecule } from 'bunshi/react';
import { useTransition } from 'react';

import {
  StackedRadioGroup,
  StackedRadioGroupItem,
} from '@v/ui/custom/stacked-radio';
import { officialThemes } from '../../../stores/catalog';
import { OfficialThemeThumbnail } from '../../official-theme-card';
import { TemplateStoreMolecule } from './store';
import { useSelectedTheme } from './use-selected-theme';

export function ThemeSelect({ children }: React.PropsWithChildren) {
  const { templateStoreProxy } = useMolecule(TemplateStoreMolecule);
  const selectedTheme = useSelectedTheme();
  const [, startTransition] = useTransition();

  return (
    <div className="grid gap-2">
      {children}
      <StackedRadioGroup
        className="grid-cols-2"
        value={selectedTheme}
        onValueChange={(value) => {
          startTransition(() => templateStoreProxy.selectTheme(value));
        }}
      >
        {Object.entries(officialThemes).map(([value, theme]) => (
          <StackedRadioGroupItem
            key={value}
            value={value}
            required
            media={
              <OfficialThemeThumbnail theme={theme} className="aspect-square" />
            }
          >
            {theme.title}
          </StackedRadioGroupItem>
        ))}
      </StackedRadioGroup>
    </div>
  );
}
