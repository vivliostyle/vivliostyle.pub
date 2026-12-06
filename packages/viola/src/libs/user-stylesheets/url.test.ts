import { describe, expect, it } from 'vitest';

import { resolveStylesheetUrl } from './url';

describe('resolveStylesheetUrl', () => {
  it('names a file of the entry context from a stylesheet outside it', () => {
    expect(
      resolveStylesheetUrl('assets/fonts/a.woff2', 'fonts.css', 'drafts'),
    ).toEqual({
      kind: 'project',
      url: 'assets/fonts/a.woff2',
      urlPath: 'assets/fonts/a.woff2',
      path: 'drafts/assets/fonts/a.woff2',
    });
  });

  it('does not take the entry context from the URL', () => {
    expect(
      resolveStylesheetUrl('drafts/assets/a.woff2', 'fonts.css', 'drafts'),
    ).toMatchObject({ path: 'drafts/drafts/assets/a.woff2' });
  });

  it('resolves against where the stylesheet sits', () => {
    expect(
      resolveStylesheetUrl('../assets/a.woff2?v=2#x', 'styles/f.css', ''),
    ).toEqual({
      kind: 'project',
      url: '../assets/a.woff2?v=2#x',
      urlPath: 'assets/a.woff2',
      path: 'assets/a.woff2',
    });
    expect(
      resolveStylesheetUrl('./a.woff2', 'styles/f.css', './drafts/'),
    ).toMatchObject({
      urlPath: 'styles/a.woff2',
      path: 'drafts/styles/a.woff2',
    });
  });

  it('names the file a percent-encoded URL names', () => {
    expect(
      resolveStylesheetUrl('fonts/my%20font%E3%81%82.woff2', 'f.css', ''),
    ).toMatchObject({
      urlPath: 'fonts/my fontあ.woff2',
      path: 'fonts/my fontあ.woff2',
    });
    expect(resolveStylesheetUrl('%2e%2e/a.woff2', 'f.css', '')).toEqual({
      kind: 'outside',
      url: '%2e%2e/a.woff2',
    });
  });

  it('tells URLs that name no file of the project apart', () => {
    expect(resolveStylesheetUrl('../a.woff2', 'f.css', 'drafts')).toEqual({
      kind: 'outside',
      url: '../a.woff2',
    });
    expect(resolveStylesheetUrl('/a.woff2', 'f.css', '')).toEqual({
      kind: 'root-relative',
      url: '/a.woff2',
    });
    for (const url of [
      'https://cdn.test/a.woff2',
      '//cdn.test/a.woff2',
      'data:font/woff2;base64,AAAA',
    ]) {
      expect(resolveStylesheetUrl(url, 'f.css', '')).toEqual({
        kind: 'absolute',
        url,
      });
    }
  });
});
