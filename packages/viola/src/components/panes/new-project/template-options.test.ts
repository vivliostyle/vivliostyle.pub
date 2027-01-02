import { describe, expect, it } from 'vitest';

import { officialTemplates, officialThemes } from '../../../stores/catalog';
import { findTemplate, listTemplateOptions } from './template-options';

const common = Object.keys(officialTemplates);
const values = (theme?: string) =>
  listTemplateOptions(theme).map(({ value }) => value);

describe('listTemplateOptions', () => {
  it('lists only the common templates without a theme that provides any', () => {
    expect(values()).toEqual(common);
    expect(values('@vivliostyle/theme-base')).toEqual(common);
    expect(values('theme-outside-the-catalog')).toEqual(common);
  });

  it('adds the templates of the theme after the common ones', () => {
    expect(values('@vivliostyle/theme-gutenberg')).toEqual([
      ...common,
      '@vivliostyle/theme-gutenberg/fang',
      '@vivliostyle/theme-gutenberg/alice',
      '@vivliostyle/theme-gutenberg/sherlock',
    ]);
  });
});

describe('findTemplate', () => {
  it('finds the template of every option', () => {
    for (const theme of Object.keys(officialThemes)) {
      for (const { value, template } of listTemplateOptions(theme)) {
        expect(findTemplate(value)).toEqual(template);
      }
    }
  });

  it('finds nothing for an unknown value', () => {
    expect(findTemplate(undefined)).toBeUndefined();
    expect(findTemplate('toString')).toBeUndefined();
    expect(findTemplate('@vivliostyle/theme-bunko/unknown')).toBeUndefined();
  });
});
