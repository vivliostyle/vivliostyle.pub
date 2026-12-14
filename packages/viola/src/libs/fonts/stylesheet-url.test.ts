import { describe, expect, it } from 'vitest';

import {
  importsStylesheetUrl,
  parseStylesheetUrl,
  readBoundedText,
  StylesheetTooLargeError,
} from './stylesheet-url';

describe('parseStylesheetUrl', () => {
  it('takes an HTTPS URL, normalized', () => {
    expect(parseStylesheetUrl('  https://Fonts.Example.test/a b.css ')).toEqual(
      { ok: true, url: 'https://fonts.example.test/a%20b.css' },
    );
  });

  it("keeps a provider's query as written", () => {
    const url =
      'https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;700&display=swap';
    expect(parseStylesheetUrl(url)).toEqual({ ok: true, url });
  });

  it.each([
    ['', 'empty'],
    ['fonts.example.test/a.css', 'invalid'],
    ['//fonts.example.test/a.css', 'invalid'],
    ['http://fonts.example.test/a.css', 'scheme'],
    ['data:text/css,@font-face{}', 'scheme'],
    ['javascript:alert(1)', 'scheme'],
    ['file:///etc/passwd', 'scheme'],
    ['https://user:secret@fonts.example.test/a.css', 'credentials'],
    [`https://fonts.example.test/${'a'.repeat(2100)}`, 'too-long'],
  ])('refuses %j', (input, problem) => {
    expect(parseStylesheetUrl(input)).toEqual({ ok: false, problem });
  });
});

const response = (body: string | Uint8Array, headers?: HeadersInit) =>
  new Response(body as BodyInit, { headers });

describe('importsStylesheetUrl', () => {
  const url = 'https://fonts.example.test/a.css';

  it('matches the URL however the project spells it', () => {
    expect(importsStylesheetUrl(url, url)).toBe(true);
    expect(importsStylesheetUrl('//fonts.example.test/a.css', url)).toBe(true);
    expect(importsStylesheetUrl('HTTPS://Fonts.Example.Test/a.css', url)).toBe(
      true,
    );
  });

  it("does not take a file of the project's for it", () => {
    expect(importsStylesheetUrl('a.css', url)).toBe(false);
    expect(importsStylesheetUrl('/a.css', url)).toBe(false);
  });

  it('tells another stylesheet apart', () => {
    expect(importsStylesheetUrl('https://fonts.example.test/b.css', url)).toBe(
      false,
    );
    expect(importsStylesheetUrl('http://fonts.example.test/a.css', url)).toBe(
      false,
    );
  });
});

describe('readBoundedText', () => {
  it('reads the text of a response', async () => {
    await expect(readBoundedText(response('@font-face{}'))).resolves.toBe(
      '@font-face{}',
    );
  });

  it('decodes characters split across chunks', async () => {
    const bytes = new TextEncoder().encode('font-family:"游明朝"');
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes.subarray(0, 14));
        controller.enqueue(bytes.subarray(14));
        controller.close();
      },
    });
    await expect(readBoundedText(new Response(stream))).resolves.toBe(
      'font-family:"游明朝"',
    );
  });

  it('gives up on a body larger than the limit', async () => {
    await expect(
      readBoundedText(response('x'.repeat(11)), 10),
    ).rejects.toBeInstanceOf(StylesheetTooLargeError);
  });

  it('gives up at once on a declared length larger than the limit', async () => {
    await expect(
      readBoundedText(response('x', { 'content-length': '11' }), 10),
    ).rejects.toBeInstanceOf(StylesheetTooLargeError);
  });
});
