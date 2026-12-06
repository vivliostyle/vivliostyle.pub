import { proxy } from 'valtio';

export interface AddFontRequest {
  tab: string;
  /** Font files to choose when the dialog opens. */
  paths: string[];
}

/**
 * A request to open the dialog to add fonts, which the fonts pane takes once
 * it is shown: a font file in Media is added where the project's fonts are
 * listed.
 */
export const addFontRequest = proxy({
  pending: null as AddFontRequest | null,
});

export function requestAddFont({
  tab = 'files',
  paths = [],
}: Partial<AddFontRequest> = {}) {
  addFontRequest.pending = { tab, paths };
}
