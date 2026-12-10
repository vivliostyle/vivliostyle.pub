import * as v from 'valibot';

import { definePaneView, type PaneViewOf } from '../../libs/pane-view';

export const editPaneViewDefinition = definePaneView({
  mode: { schema: v.picklist(['visual', 'source']), default: 'visual' },
});

export type EditPaneView = PaneViewOf<typeof editPaneViewDefinition>;
export type EditorMode = EditPaneView['mode'];
