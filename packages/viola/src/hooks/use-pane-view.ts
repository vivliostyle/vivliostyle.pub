import type { RegisteredRouter, RouteIds } from '@tanstack/react-router';
import {
  deepEqual,
  useMatch,
  useNavigate,
  useRouter,
  useRouterState,
} from '@tanstack/react-router';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import {
  type PaneViewDefinition,
  pickPaneView,
  syncPaneView,
} from '../libs/pane-view';

type RouteId = RouteIds<RegisteredRouter['routeTree']>;

// Typing a search query would otherwise navigate on every keystroke.
const URL_UPDATE_DELAY = 300;

/**
 * Mirrors a pane's view to the URL of its route while that route is the
 * current one. The pane owns the view, since it stays open beside the
 * preview while another route is current; once its route is current again,
 * a URL that lacks the view gets it back, and one that holds another view,
 * as a pasted link does, hands it to `onExternalChange`.
 */
export function usePaneViewInUrl<S extends Record<string, unknown>>({
  from,
  definition,
  state,
  onExternalChange,
}: {
  from: RouteId;
  definition: PaneViewDefinition<S>;
  state: S;
  onExternalChange: (state: S) => void;
}): void {
  const routeMatch = useMatch({ from: from as never, shouldThrow: false }) as
    | {
        search: Record<string, unknown>;
        fullPath: string;
        pathname: string;
        params: Record<string, string>;
      }
    | undefined;
  const match = routeMatch && {
    ...routeMatch,
    view: pickPaneView(definition, routeMatch.search),
  };
  // A pane that a route's `beforeLoad` shows mounts while the router still
  // holds the matches of the previous location, such as another file's view.
  const isLoading = useRouterState({ select: (state) => state.isLoading });
  const navigate = useNavigate();
  const router = useRouter();
  const written = useRef<S | undefined>(undefined);
  // The URL lags behind a write, and a render in between still shows the
  // value written before it, which must not be taken for a pasted link.
  const pending = useRef<S[]>([]);
  const latest = useRef({ match, state, onExternalChange });
  useLayoutEffect(() => {
    latest.current = { match, state, onExternalChange };
  });

  // Keyed by value, so that a view rebuilt on every render, as one read from
  // a store is, does not restart the delay.
  const urlKey = match ? JSON.stringify(match.view) : undefined;
  const stateKey = JSON.stringify(state);
  useEffect(() => {
    const { match, state, onExternalChange } = latest.current;
    if (!match || isLoading) {
      return;
    }
    const seen = pending.current.findIndex((value) =>
      deepEqual(value, match.view),
    );
    if (seen !== -1) {
      written.current = match.view;
      pending.current = pending.current.slice(seen + 1);
    }
    const action = syncPaneView({
      url: match.view,
      state,
      written: written.current,
      defaults: definition.defaults,
    });
    if (action === 'none' || action === 'import') {
      written.current = match.view;
      if (action === 'import') {
        pending.current = [];
        onExternalChange(match.view);
      }
      return;
    }
    const timer = setTimeout(() => {
      // The location may have moved on before React rendered without the
      // route, and replacing it would take the user back to the pane.
      if (router.latestLocation.pathname !== match.pathname) {
        return;
      }
      pending.current.push(state);
      void navigate({
        to: match.fullPath as never,
        params: match.params as never,
        search: ((prev: Record<string, unknown>) => ({
          ...prev,
          ...state,
        })) as never,
        replace: true,
        resetScroll: false,
      });
    }, URL_UPDATE_DELAY);
    return () => clearTimeout(timer);
  }, [urlKey, stateKey, isLoading, definition, navigate, router]);
}

/**
 * {@link usePaneViewInUrl} for a view the pane holds in its own state.
 * `revision` changes each time the view is taken from the URL, for a pane
 * whose content reads the view only when it mounts to remount it by.
 */
export function usePaneViewState<S extends Record<string, unknown>>({
  from,
  definition,
  initialState,
}: {
  from: RouteId;
  definition: PaneViewDefinition<S>;
  initialState: S | (() => S);
}) {
  const [state, setState] = useState(initialState);
  const [revision, setRevision] = useState(0);
  usePaneViewInUrl({
    from,
    definition,
    state,
    onExternalChange: (next) => {
      setState(next);
      setRevision((prev) => prev + 1);
    },
  });
  return [state, setState, revision] as const;
}
