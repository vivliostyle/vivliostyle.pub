import * as v from 'valibot';

import {
  DEFAULT_THEME_SCOPE,
  THEME_SCOPES,
  type ThemeScopeId,
} from '../../libs/theme-variables/scopes';

export type ThemeCssEditorMode = 'settings' | 'css';

/** What the editor shows, apart from the CSS it edits. */
export interface ThemeCssEditorView {
  mode: ThemeCssEditorMode;
  query: string;
  scope: ThemeScopeId;
  modifiedOnly: boolean;
  showAdvanced: boolean;
  /** The section picked, or `null` for the editor's own choice. */
  section: string | null;
}

export const defaultThemeCssEditorView: ThemeCssEditorView = {
  mode: 'settings',
  query: '',
  scope: DEFAULT_THEME_SCOPE,
  modifiedOnly: false,
  showAdvanced: false,
  section: null,
};

// A link may carry anything, and a value the editor cannot take is dropped
// rather than making the route fail.
const lenient = <T extends v.GenericSchema>(schema: T) =>
  v.fallback(v.optional(schema), undefined);

export const ThemeCssEditorSearchSchema = v.object({
  mode: lenient(v.picklist(['settings', 'css'])),
  q: lenient(v.string()),
  scope: lenient(v.picklist(THEME_SCOPES.map(({ id }) => id))),
  modified: lenient(v.boolean()),
  advanced: lenient(v.boolean()),
  section: lenient(v.string()),
});

export type ThemeCssEditorSearch = v.InferOutput<
  typeof ThemeCssEditorSearchSchema
>;

export function viewFromSearch(
  search: ThemeCssEditorSearch,
): ThemeCssEditorView {
  const d = defaultThemeCssEditorView;
  return {
    mode: search.mode ?? d.mode,
    query: search.q ?? d.query,
    scope: search.scope ?? d.scope,
    modifiedOnly: search.modified ?? d.modifiedOnly,
    showAdvanced: search.advanced ?? d.showAdvanced,
    section: search.section ?? d.section,
  };
}

/** Leaves out what the view has by default, to keep the URL short. */
export function searchFromView(view: ThemeCssEditorView): ThemeCssEditorSearch {
  const d = defaultThemeCssEditorView;
  return {
    mode: view.mode !== d.mode ? view.mode : undefined,
    q: view.query !== d.query ? view.query : undefined,
    scope: view.scope !== d.scope ? view.scope : undefined,
    modified: view.modifiedOnly || undefined,
    advanced: view.showAdvanced || undefined,
    section: view.section ?? undefined,
  };
}

export function isSameSearch(
  a: ThemeCssEditorSearch,
  b: ThemeCssEditorSearch,
): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].every(
    (key) =>
      a[key as keyof ThemeCssEditorSearch] ===
      b[key as keyof ThemeCssEditorSearch],
  );
}
