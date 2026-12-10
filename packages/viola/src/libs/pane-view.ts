import { deepEqual } from '@tanstack/react-router';
import * as v from 'valibot';

/** What a pane shows, kept in the URL query under the same keys. */
export interface PaneViewDefinition<S extends Record<string, unknown>> {
  schema: v.GenericSchema<Partial<S>, S>;
  defaults: S;
}

export type PaneViewOf<D> = D extends PaneViewDefinition<infer S> ? S : never;

/**
 * Declares the fields of a pane's view, each with the values it takes and
 * the one it has when the URL leaves it out. A value the field cannot take
 * falls back to the default rather than failing the route, as a link may
 * carry anything.
 */
export function definePaneView<
  F extends Record<string, v.GenericSchema<unknown>>,
>(
  fields: {
    [K in keyof F]: { schema: F[K]; default: v.InferOutput<F[K]> };
  },
): PaneViewDefinition<{ [K in keyof F]: v.InferOutput<F[K]> }> {
  const entries: Record<string, v.GenericSchema> = {};
  const defaults: Record<string, unknown> = {};
  for (const [key, field] of Object.entries(fields) as [
    string,
    { schema: v.GenericSchema; default: unknown },
  ][]) {
    entries[key] = v.optional(
      v.fallback(field.schema, field.default),
      field.default,
    );
    defaults[key] = field.default;
  }
  return {
    schema: v.object(entries) as never,
    defaults: defaults as never,
  };
}

/**
 * Takes the pane's own fields out of a route's search, which also holds
 * those of its parent routes and any other key the URL has.
 */
export function pickPaneView<S extends Record<string, unknown>>(
  { defaults }: PaneViewDefinition<S>,
  search: Record<string, unknown>,
): S {
  return Object.fromEntries(
    Object.keys(defaults).map((key) => [key, search[key]]),
  ) as S;
}

/**
 * Decides what a pane does about the URL of its route, which it mirrors its
 * view to: `write` its view, `import` the URL's view, or nothing.
 *
 * A URL that differs from what the pane wrote last came from elsewhere, such
 * as a pasted link, and its view is taken in. One that holds only defaults
 * asks for nothing, as a menu's link does, and gets the pane's view back.
 */
export function syncPaneView<S extends Record<string, unknown>>({
  url,
  state,
  written,
  defaults,
}: {
  url: S;
  state: S;
  /** What the pane last wrote to the URL or took from it. */
  written: S | undefined;
  defaults: S;
}): 'none' | 'write' | 'import' {
  if (deepEqual(url, state)) {
    return 'none';
  }
  if ((written && deepEqual(url, written)) || deepEqual(url, defaults)) {
    return 'write';
  }
  return 'import';
}
