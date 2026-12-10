import type { HistoryState } from '@tanstack/react-router';

import { router } from '../../router';
import { $ui } from '../accessors';

// Kept in the state of a history entry pushed to open a modal, so that closing
// it returns to the entry it was opened from rather than adding another entry
// of the same page
const MODAL_PUSHED = 'dedicatedModalPushed';

/**
 * Opens a pane as the dedicated modal through the URL, so that a reload keeps
 * it open. The pane must define how it shows as a modal and take no props.
 */
export async function openModalInUrl(type: keyof PanePropertyMap) {
  await router.navigate({
    to: '.',
    search: (prev) => ({ ...prev, modal: type }),
    state: (prev) => ({ ...prev, [MODAL_PUSHED]: true }) as HistoryState,
  });
}

/** Closes the dedicated modal, and takes it out of the URL if it is there. */
export async function closeDedicatedModal() {
  $ui.closeModal();
  const { search, state } = router.state.location;
  if (search.modal === undefined) {
    return;
  }
  if (MODAL_PUSHED in state) {
    router.history.back();
    return;
  }
  await router.navigate({
    to: '.',
    search: ({ modal: _, ...rest }) => rest,
    replace: true,
  });
}
