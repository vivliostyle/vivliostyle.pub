import type { ThemeTemplate } from '../../../stores/actions/resolve-template-source';
import {
  isOfficialTemplateId,
  type OfficialTemplateId,
  officialTemplates,
  officialThemes,
} from '../../../stores/catalog';

export type TemplateOption =
  | { value: OfficialTemplateId; template: OfficialTemplateId }
  | {
      value: string;
      template: ThemeTemplate;
      name: string;
      themeTitle: string;
    };

function listThemeTemplates(packageName: string): TemplateOption[] {
  if (!Object.hasOwn(officialThemes, packageName)) {
    return [];
  }
  const { version, title, templates } = officialThemes[packageName];
  return templates.map(({ id, name, path }) => ({
    value: `${packageName}/${id}`,
    template: { packageName, version, path },
    name,
    themeTitle: title,
  }));
}

/** The common templates, followed by those the theme provides. */
export function listTemplateOptions(
  themePackageName: string | undefined,
): TemplateOption[] {
  return [
    ...Object.keys(officialTemplates)
      .filter(isOfficialTemplateId)
      .map((id) => ({ value: id, template: id })),
    ...(themePackageName ? listThemeTemplates(themePackageName) : []),
  ];
}

export function findTemplate(
  value: string | undefined,
): OfficialTemplateId | ThemeTemplate | undefined {
  if (isOfficialTemplateId(value)) {
    return value;
  }
  return Object.keys(officialThemes)
    .flatMap(listThemeTemplates)
    .find((option) => option.value === value)?.template;
}
