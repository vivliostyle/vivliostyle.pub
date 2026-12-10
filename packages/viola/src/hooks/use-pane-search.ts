import type { RegisteredRouter, RouteIds } from '@tanstack/react-router';
import { useMatch, useNavigate } from '@tanstack/react-router';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import {
  type PaneSearch,
  pickPaneSearch,
  syncPaneSearch,
} from '../libs/pane-search';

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
export function usePaneSearch<S extends Record<string, unknown>>({
  from,
  search,
  state,
  onExternalChange,
}: {
  from: RouteId;
  search: PaneSearch<S>;
  state: S;
  onExternalChange: (state: S) => void;
}): void {
  const routeMatch = useMatch({ from: from as never, shouldThrow: false }) as
    | {
        search: Record<string, unknown>;
        fullPath: string;
        params: Record<string, string>;
      }
    | undefined;
  const match = routeMatch && {
    ...routeMatch,
    search: pickPaneSearch(search, routeMatch.search),
  };
  const navigate = useNavigate();
  const written = useRef<S | undefined>(undefined);
  const latest = useRef({ match, state, onExternalChange });
  useLayoutEffect(() => {
    latest.current = { match, state, onExternalChange };
  });

  // Keyed by value, so that a view rebuilt on every render, as one read from
  // a store is, does not restart the delay.
  const urlKey = match ? JSON.stringify(match.search) : undefined;
  const stateKey = JSON.stringify(state);
  useEffect(() => {
    const { match, state, onExternalChange } = latest.current;
    if (!match) {
      return;
    }
    const action = syncPaneSearch({
      url: match.search,
      state,
      written: written.current,
      defaults: search.defaults,
    });
    if (action === 'none' || action === 'import') {
      written.current = match.search;
      if (action === 'import') {
        onExternalChange(match.search);
      }
      return;
    }
    const timer = setTimeout(() => {
      written.current = state;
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
  }, [urlKey, stateKey, search, navigate]);
}

/**
 * {@link usePaneSearch} for a view the pane holds in its own state.
 * `revision` changes each time the view is taken from the URL, for a pane
 * whose content reads the view only when it mounts to remount it by.
 */
export function usePaneSearchState<S extends Record<string, unknown>>({
  from,
  search,
  initialState,
}: {
  from: RouteId;
  search: PaneSearch<S>;
  initialState: S | (() => S);
}) {
  const [state, setState] = useState(initialState);
  const [revision, setRevision] = useState(0);
  usePaneSearch({
    from,
    search,
    state,
    onExternalChange: (next) => {
      setState(next);
      setRevision((prev) => prev + 1);
    },
  });
  return [state, setState, revision] as const;
}
