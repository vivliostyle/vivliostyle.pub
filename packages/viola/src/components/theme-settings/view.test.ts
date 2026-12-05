import * as v from 'valibot';
import { describe, expect, it } from 'vitest';

import {
  defaultThemeCssEditorView,
  isSameSearch,
  searchFromView,
  ThemeCssEditorSearchSchema,
  type ThemeCssEditorView,
  viewFromSearch,
} from './view';

describe('theme CSS editor view in the URL', () => {
  it('leaves the defaults out of the URL', () => {
    expect(
      Object.values(searchFromView(defaultThemeCssEditorView)).filter(
        (value) => value !== undefined,
      ),
    ).toEqual([]);
  });

  it('reads back the view it writes', () => {
    const view: ThemeCssEditorView = {
      mode: 'css',
      query: 'font',
      scope: 'page',
      modifiedOnly: true,
      showAdvanced: true,
      section: 'group:page',
    };

    const search = v.parse(ThemeCssEditorSearchSchema, searchFromView(view));

    expect(viewFromSearch(search)).toEqual(view);
  });

  it('drops what the editor cannot take instead of failing', () => {
    const search = v.parse(ThemeCssEditorSearchSchema, {
      mode: 'gui',
      scope: 'nowhere',
      modified: 'yes',
      q: 'margin',
    });

    expect(viewFromSearch(search)).toEqual({
      ...defaultThemeCssEditorView,
      query: 'margin',
    });
  });

  it('tells searches apart by their values, not by absent keys', () => {
    expect(isSameSearch({ q: 'a', scope: undefined }, { q: 'a' })).toBe(true);
    expect(isSameSearch({ q: 'a' }, { q: 'b' })).toBe(false);
  });
});
