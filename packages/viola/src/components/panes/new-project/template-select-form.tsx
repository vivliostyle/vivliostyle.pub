import { useMolecule } from 'bunshi/react';
import { useTransition } from 'react';
import { useSnapshot } from 'valtio';

import {
  StackedRadioGroup,
  StackedRadioGroupItem,
} from '@v/ui/custom/stacked-radio';
import { m } from '../../../generated/paraglide/messages';
import type { OfficialTemplateId } from '../../../stores/catalog';
import { TemplateStoreMolecule } from './store';
import { listTemplateOptions } from './template-options';
import { ThemeSelect } from './theme-select';
import { useSelectedTheme } from './use-selected-theme';

const officialTemplateMessages: Record<
  OfficialTemplateId,
  { title: () => string; description: () => string }
> = {
  blank: {
    title: m.new_project_template_blank_title,
    description: m.new_project_template_blank_description,
  },
  basic: {
    title: m.new_project_template_basic_title,
    description: m.new_project_template_basic_description,
  },
  'basic-ja': {
    title: m.new_project_template_basic_ja_title,
    description: m.new_project_template_basic_ja_description,
  },
};

export function TemplateSelectForm() {
  const { templateStoreProxy } = useMolecule(TemplateStoreMolecule);
  const snap = useSnapshot(templateStoreProxy);
  const selectedTheme = useSelectedTheme();
  const [, startTransition] = useTransition();

  return (
    <form className="contents">
      <div className="grid gap-4">
        <h3 className="text-xl font-bold">
          {m.new_project_template_section_title()}
        </h3>
        <StackedRadioGroup
          className="grid-cols-2"
          value={snap.selected}
          onValueChange={(value) => {
            startTransition(() => templateStoreProxy.selectTemplate(value));
          }}
        >
          {listTemplateOptions(selectedTheme).map((option) => {
            const { title, description } =
              'name' in option
                ? {
                    title: option.name,
                    description: m.new_project_template_theme_description({
                      theme: option.themeTitle,
                    }),
                  }
                : {
                    title: officialTemplateMessages[option.value].title(),
                    description:
                      officialTemplateMessages[option.value].description(),
                  };
            return (
              <StackedRadioGroupItem key={option.value} value={option.value}>
                {title}
                <p className="text-xs text-muted-foreground">{description}</p>
              </StackedRadioGroupItem>
            );
          })}
        </StackedRadioGroup>
        <ThemeSelect>
          <span className="text-l font-bold">
            {m.new_project_theme_label()}
          </span>
        </ThemeSelect>
      </div>
    </form>
  );
}
