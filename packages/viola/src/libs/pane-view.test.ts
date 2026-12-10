import * as v from 'valibot';
import { describe, expect, it } from 'vitest';

import { definePaneView, pickPaneView, syncPaneView } from './pane-view';

const definition = definePaneView({
  mode: { schema: v.picklist(['settings', 'css']), default: 'settings' },
  query: { schema: v.string(), default: '' },
  advanced: { schema: v.boolean(), default: false },
  section: { schema: v.nullable(v.string()), default: null },
});
const { defaults } = definition;

describe('definePaneView', () => {
  it('gives the defaults for what the URL leaves out', () => {
    expect(v.parse(definition.schema, {})).toEqual(defaults);
    expect(v.parse(definition.schema, { query: 'margin' })).toEqual({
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

    expect(v.parse(definition.schema, view)).toEqual(view);
  });

  it('drops what a field cannot take instead of failing', () => {
    expect(
      v.parse(definition.schema, {
        mode: 'gui',
        query: 42,
        advanced: 'yes',
        section: 'group:page',
      }),
    ).toEqual({ ...defaults, section: 'group:page' });
  });
});

describe('pickPaneView', () => {
  it('leaves out the keys of other routes and unknown ones', () => {
    const view = { ...defaults, query: 'font' };

    expect(
      pickPaneView(definition, { ...view, modal: 'add-font', foo: '1' }),
    ).toEqual(view);
  });

  it('does not take in a view when only other keys differ', () => {
    const view = { ...defaults, query: 'font' };
    const url = pickPaneView(definition, { ...view, modal: 'add-font' });

    expect(syncPaneView({ url, state: view, written: view, defaults })).toBe(
      'none',
    );
  });
});

describe('syncPaneView', () => {
  const view = { ...defaults, query: 'font' };
  const other = { ...defaults, mode: 'css' as const };

  it('does nothing while the URL holds the view', () => {
    expect(
      syncPaneView({ url: view, state: view, written: undefined, defaults }),
    ).toBe('none');
    expect(
      syncPaneView({
        url: defaults,
        state: defaults,
        written: view,
        defaults,
      }),
    ).toBe('none');
  });

  it('writes a view that changed since the pane last wrote it', () => {
    expect(
      syncPaneView({ url: view, state: other, written: view, defaults }),
    ).toBe('write');
  });

  it('writes the view back to a URL that holds only defaults', () => {
    expect(
      syncPaneView({ url: defaults, state: view, written: other, defaults }),
    ).toBe('write');
    expect(
      syncPaneView({
        url: defaults,
        state: view,
        written: undefined,
        defaults,
      }),
    ).toBe('write');
  });

  it('takes in a view that came from elsewhere', () => {
    expect(
      syncPaneView({ url: other, state: view, written: view, defaults }),
    ).toBe('import');
    expect(
      syncPaneView({ url: other, state: view, written: undefined, defaults }),
    ).toBe('import');
  });
});
