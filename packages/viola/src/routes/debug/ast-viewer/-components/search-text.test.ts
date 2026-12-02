import { describe, expect, it } from 'vitest';

import { decodeSearchText, encodeSearchText } from './search-text';

describe('search text', () => {
  it.each([
    '',
    'a',
    '# 見出し\n\n*em* {.class} 𠮷',
    '>?~\u0000￿',
  ])('round-trips %j', (text) => {
    expect(decodeSearchText(encodeSearchText(text))).toBe(text);
  });

  it('round-trips text longer than one chunk', () => {
    const text = 'あいう'.repeat(40_000);
    expect(decodeSearchText(encodeSearchText(text))).toBe(text);
  });

  it('writes only characters a URL keeps as they are', () => {
    expect(encodeSearchText('>?>?~ÿ'.repeat(10))).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it('decodes links written in base62', () => {
    expect(decodeSearchText('4pHnkcEBCPXPMdmsKOms1qq')).toBe(
      '# 見出し\n\n*em*',
    );
  });

  it('rejects values that are not encoded text', () => {
    expect(decodeSearchText('not+base62')).toBeUndefined();
    expect(decodeSearchText('-a')).toBeUndefined();
  });
});
