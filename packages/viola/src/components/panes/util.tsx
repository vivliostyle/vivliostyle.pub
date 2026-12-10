import { invariant } from 'outvariant';
import { createContext, useContext } from 'react';

import { ScrollOverflow, PaneContainer as UiPaneContainer } from '@v/ui/pane';

export { ScrollOverflow };

export interface PaneDefinition<P> {
  title: React.ComponentType<P>;
  content: React.ComponentType<P>;
  hideTitle?: boolean;
  /**
   * How the pane shows as the dedicated modal. A pane that has it can be
   * opened as one from the URL.
   */
  modal?: {
    description?: React.ComponentType<P>;
    /** Classes of the dialog, such as its width. */
    className?: string;
  };
}

export function createPane<P, D = PaneDefinition<P>>(definition: D): D {
  return definition;
}

export const PaneContext = createContext<
  // biome-ignore lint/suspicious/noExplicitAny: any
  (PaneDefinition<any> & { props: any; inModal?: boolean }) | null
>(null);

// Binds the `@v/ui` pane layout to the active pane's context, so core panes get
// their title and `hideTitle` automatically. Extensions use the prop-based
// `@v/ui/pane` component directly instead.
export function PaneContainer({
  fullWidth,
  children,
}: React.PropsWithChildren<{ fullWidth?: boolean }>) {
  const context = useContext(PaneContext);
  invariant(context, 'PaneContext not found');
  // The modal has a title of its own and is narrower than a pane
  if (context.inModal) {
    return children;
  }

  return (
    <UiPaneContainer
      title={<context.title {...context.props} />}
      hideTitle={context.hideTitle}
      fullWidth={fullWidth}
    >
      {children}
    </UiPaneContainer>
  );
}
