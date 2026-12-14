import * as v from 'valibot';
import { describe, expect, it } from 'vitest';

import { editPaneViewDefinition } from './edit-view';

const { schema, defaults } = editPaneViewDefinition;

describe('editPaneViewDefinition', () => {
  it('opens the visual editor when the URL names no mode', () => {
    expect(defaults).toEqual({ mode: 'visual' });
    expect(v.parse(schema, {})).toEqual({ mode: 'visual' });
  });

  it('takes the mode the URL names', () => {
    expect(v.parse(schema, { mode: 'source' })).toEqual({ mode: 'source' });
    expect(v.parse(schema, { mode: 'visual' })).toEqual({ mode: 'visual' });
  });

  it('opens the visual editor for a mode it does not know', () => {
    expect(v.parse(schema, { mode: 'raw' })).toEqual({ mode: 'visual' });
  });
});
