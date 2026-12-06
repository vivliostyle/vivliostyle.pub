import * as v from 'valibot';

import { definePaneSearch, type PaneSearchState } from '../../libs/pane-search';
import {
  DEFAULT_THEME_SCOPE,
  THEME_SCOPES,
} from '../../libs/theme-variables/scopes';

/** What the editor shows, apart from the CSS it edits. */
export const themeCssEditorSearch = definePaneSearch({
  mode: { schema: v.picklist(['settings', 'css']), default: 'settings' },
  query: { schema: v.string(), default: '' },
  scope: {
    schema: v.picklist(THEME_SCOPES.map(({ id }) => id)),
    default: DEFAULT_THEME_SCOPE,
  },
  modifiedOnly: { schema: v.boolean(), default: false },
  showAdvanced: { schema: v.boolean(), default: false },
  /** The section picked, or `null` for the editor's own choice. */
  section: { schema: v.nullable(v.string()), default: null },
});

export type ThemeCssEditorView = PaneSearchState<typeof themeCssEditorSearch>;
export type ThemeCssEditorMode = ThemeCssEditorView['mode'];

export const defaultThemeCssEditorView = themeCssEditorSearch.defaults;
