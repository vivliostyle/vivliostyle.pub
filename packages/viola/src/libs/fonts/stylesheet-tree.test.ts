import { describe, expect, it, vi } from 'vitest';

import {
  loadStylesheetTree,
  MAX_IMPORT_DEPTH,
  MAX_IMPORTED_STYLESHEETS,
} from './stylesheet-tree';
import { MAX_STYLESHEET_BYTES } from './stylesheet-url';

const site = (sheets: Record<string, string>) =>
  vi.fn(async (url: string) => {
    const css = sheets[url];
    if (css === undefined) {
      throw new Error('404');
    }
    return css;
  });

const importsOf = (urls: string[]) =>
  urls.map((url) => `@import "${url}";`).join('\n');

describe('loadStylesheetTree', () => {
  it('puts a stylesheet after those it imports, and fetches each once', async () => {
    const load = site({
      'https://a.test/root.css': importsOf(['sub/b.css', 'c.css']),
      'https://a.test/sub/b.css': importsOf(['d.css', '../root.css']),
      'https://a.test/c.css': importsOf(['sub/d.css', 'c.css']),
      'https://a.test/sub/d.css': '',
    });
    const { sheets, failures } = await loadStylesheetTree(
      'https://a.test/root.css',
      load,
    );
    expect(sheets.map((it) => it.baseUrl)).toEqual([
      'https://a.test/sub/d.css',
      'https://a.test/sub/b.css',
      'https://a.test/c.css',
      'https://a.test/root.css',
    ]);
    expect(failures).toEqual([]);
    expect(load).toHaveBeenCalledTimes(4);
  });

  it('does not fetch a protocol-relative stylesheet again when it imports itself', async () => {
    const load = site({ '//a.test/a.css': '@import "a.css";' });
    await loadStylesheetTree('//a.test/a.css', load);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('reads on past imports it cannot fetch', async () => {
    const load = site({
      'https://a.test/root.css': importsOf([
        'missing.css',
        'http://plain.test/p.css',
        'b.css',
      ]),
      'https://a.test/b.css': '',
    });
    const { sheets, failures } = await loadStylesheetTree(
      'https://a.test/root.css',
      load,
    );
    expect(sheets).toHaveLength(2);
    expect(failures).toEqual([
      { url: 'http://plain.test/p.css', kind: 'unsupported-scheme' },
      {
        url: 'https://a.test/missing.css',
        kind: 'fetch',
        error: new Error('404'),
      },
    ]);
  });

  it('stops at the depth limit', async () => {
    const load = vi.fn(async (url: string) => {
      const depth = Number(url.match(/(\d+)\.css$/)?.[1]);
      return `@import "${depth + 1}.css";`;
    });
    const { sheets, failures } = await loadStylesheetTree(
      'https://a.test/0.css',
      load,
    );
    expect(sheets).toHaveLength(MAX_IMPORT_DEPTH + 1);
    expect(load).toHaveBeenCalledTimes(MAX_IMPORT_DEPTH + 1);
    expect(failures).toEqual([
      { url: `https://a.test/${MAX_IMPORT_DEPTH + 1}.css`, kind: 'limit' },
    ]);
  });

  it('stops at the limit of stylesheets, keeping those written first', async () => {
    const urls = Array.from(
      { length: MAX_IMPORTED_STYLESHEETS + 2 },
      (_, i) => `https://a.test/${i}.css`,
    );
    const load = vi.fn(async (url: string) =>
      url.endsWith('root.css') ? importsOf(urls) : '',
    );
    const { sheets, failures } = await loadStylesheetTree(
      'https://a.test/root.css',
      load,
    );
    expect(load).toHaveBeenCalledTimes(MAX_IMPORTED_STYLESHEETS);
    expect(sheets).toHaveLength(MAX_IMPORTED_STYLESHEETS);
    expect(failures).toEqual(
      urls
        .slice(MAX_IMPORTED_STYLESHEETS - 1)
        .map((url) => ({ url, kind: 'limit' })),
    );
  });

  it('leaves out imports past the limit however many there are', async () => {
    const count = 200_000;
    const css = importsOf(Array.from({ length: count }, (_, i) => `${i}`));
    expect(css.length).toBeLessThan(MAX_STYLESHEET_BYTES);
    const { sheets, failures } = await loadStylesheetTree(
      'https://a.test/root.css',
      async (url) => (url.endsWith('root.css') ? css : ''),
    );
    expect(sheets).toHaveLength(MAX_IMPORTED_STYLESHEETS);
    expect(failures).toHaveLength(count + 1 - MAX_IMPORTED_STYLESHEETS);
  });
});
