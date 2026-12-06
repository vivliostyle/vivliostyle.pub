import { m } from '../../generated/paraglide/messages';
import { FontList } from './fonts/font-list';
import { createPane, PaneContainer, ScrollOverflow } from './util';

type FontsPaneProperty = object;

declare global {
  interface PanePropertyMap {
    fonts: FontsPaneProperty;
  }
}

export const Pane = createPane<FontsPaneProperty>({
  title: () => m.fonts_pane_title(),
  content: () => (
    <ScrollOverflow>
      <PaneContainer>
        <FontList />
      </PaneContainer>
    </ScrollOverflow>
  ),
});
