import * as v from 'valibot';
import { describe, expect, it } from 'vitest';

import {
  definePaneSearch,
  pickPaneSearch,
  syncPaneSearch,
} from './pane-search';

const search = definePaneSearch({
  mode: { schema: v.picklist(['settings', 'css']), default: 'settings' },
  query: { schema: v.string(), default: '' },
  advanced: { schema: v.boolean(), default: false },
  section: { schema: v.nullable(v.string()), default: null },
});
const { defaults } = search;

describe('definePaneSearch', () => {
  it('gives the defaults for what the URL leaves out', () => {
    expect(v.parse(search.schema, {})).toEqual(defaults);
    expect(v.parse(search.schema, { query: 'margin' })).toEqual({
      ...defaults,
      query: 'margin',
    });
  });

  it('keeps the values the fields take', () => {
    const view = {
      mode: 'css',
      query: 'font',
      advanced: true,
      section: 'group:page',
    } as const;

    expect(v.parse(search.schema, view)).toEqual(view);
  });

  it('drops what a field cannot take instead of failing', () => {
    expect(
      v.parse(search.schema, {
        mode: 'gui',
        query: 42,
        advanced: 'yes',
        section: 'group:page',
      }),
    ).toEqual({ ...defaults, section: 'group:page' });
  });
});

describe('pickPaneSearch', () => {
  it('leaves out the keys of other routes and unknown ones', () => {
    const view = { ...defaults, query: 'font' };

    expect(
      pickPaneSearch(search, { ...view, modal: 'add-font', foo: '1' }),
    ).toEqual(view);
  });

  it('does not take in a view when only other keys differ', () => {
    const view = { ...defaults, query: 'font' };
    const url = pickPaneSearch(search, { ...view, modal: 'add-font' });

    expect(syncPaneSearch({ url, state: view, written: view, defaults })).toBe(
      'none',
    );
  });
});

describe('syncPaneSearch', () => {
  const view = { ...defaults, query: 'font' };
  const other = { ...defaults, mode: 'css' as const };

  it('does nothing while the URL holds the view', () => {
    expect(
      syncPaneSearch({ url: view, state: view, written: undefined, defaults }),
    ).toBe('none');
    expect(
      syncPaneSearch({
        url: defaults,
        state: defaults,
        written: view,
        defaults,
      }),
    ).toBe('none');
  });

  it('writes a view that changed since the pane last wrote it', () => {
    expect(
      syncPaneSearch({ url: view, state: other, written: view, defaults }),
    ).toBe('write');
  });

  it('writes the view back to a URL that holds only defaults', () => {
    expect(
      syncPaneSearch({ url: defaults, state: view, written: other, defaults }),
    ).toBe('write');
    expect(
      syncPaneSearch({
        url: defaults,
        state: view,
        written: undefined,
        defaults,
      }),
    ).toBe('write');
  });

  it('takes in a view that came from elsewhere', () => {
    expect(
      syncPaneSearch({ url: other, state: view, written: view, defaults }),
    ).toBe('import');
    expect(
      syncPaneSearch({ url: other, state: view, written: undefined, defaults }),
    ).toBe('import');
  });
});
