import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { officialThemes } from './catalog';

describe('officialThemes', () => {
  it('holds the published official themes', () => {
    expect(Object.keys(officialThemes)).toHaveLength(11);
  });

  it.each(
    Object.entries(officialThemes),
  )('has what the app shows of %s', (_, theme) => {
    expect(theme.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(theme.title).not.toBe('');
    expect(theme.description.en).not.toBe('');
    expect(theme.description.ja).not.toBe('');
    const ids = theme.templates.map((it) => it.id);
    expect(new Set(ids).size).toBe(ids.length);

    const thumbnail = readFileSync(
      new URL(`../../public${theme.thumbnail}`, import.meta.url),
    );
    expect(thumbnail.toString('latin1', 8, 12)).toBe('WEBP');
  });
});
