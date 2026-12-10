import * as v from 'valibot';

import { definePaneView, type PaneViewOf } from '../../libs/pane-view';
import {
  DEFAULT_THEME_SCOPE,
  THEME_SCOPES,
} from '../../libs/theme-variables/scopes';

/** What the editor shows, apart from the CSS it edits. */
export const themeCssEditorViewDefinition = definePaneView({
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

export type ThemeCssEditorView = PaneViewOf<
  typeof themeCssEditorViewDefinition
>;
export type ThemeCssEditorMode = ThemeCssEditorView['mode'];

export const defaultThemeCssEditorView = themeCssEditorViewDefinition.defaults;
