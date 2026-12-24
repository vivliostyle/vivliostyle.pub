import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { officialThemes } from './catalog';

describe('officialThemes', () => {
  it.each(
    Object.entries(officialThemes),
  )('has distinct template ids and a thumbnail for %s', (_, theme) => {
    const ids = theme.templates.map((it) => it.id);
    expect(new Set(ids).size).toBe(ids.length);

    const thumbnail = readFileSync(
      new URL(`../../public${theme.thumbnail}`, import.meta.url),
    );
    expect(thumbnail.toString('latin1', 8, 12)).toBe('WEBP');
  });
});
