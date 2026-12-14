import { m } from '../../generated/paraglide/messages';
import { closeDedicatedModal } from '../../stores/actions/modal';
import { AddFontTabs } from './fonts/add-font-tabs';
import { createPane, PaneContainer, ScrollOverflow } from './util';

type AddFontPaneProperty = object;

declare global {
  interface PanePropertyMap {
    'add-font': AddFontPaneProperty;
  }
}

export const Pane = createPane<AddFontPaneProperty>({
  title: () => m.fonts_add_dialog_title(),
  content: () => (
    <ScrollOverflow>
      <PaneContainer>
        <AddFontTabs onAdded={() => void closeDedicatedModal()} />
      </PaneContainer>
    </ScrollOverflow>
  ),
  modal: {
    description: () => m.fonts_add_dialog_description(),
    // At its greatest height from the start, so that fonts loading or another
    // tab does not move the dialog
    className: 'h-full sm:max-w-2xl',
  },
});
