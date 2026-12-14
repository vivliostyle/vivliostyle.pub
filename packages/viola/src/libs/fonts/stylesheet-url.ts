export type StylesheetUrlProblem =
  | 'empty'
  | 'invalid'
  /** Only `https:`: anything else is either not fetched or mixed content. */
  | 'scheme'
  /** A user name or password would be written into the project's CSS. */
  | 'credentials'
  | 'too-long';

export type ParsedStylesheetUrl =
  | { ok: true; url: string }
  | { ok: false; problem: StylesheetUrlProblem };

const MAX_URL_LENGTH = 2048;

/** Reads a URL pasted to add an external stylesheet with. */
export function parseStylesheetUrl(input: string): ParsedStylesheetUrl {
  const text = input.trim();
  if (text === '') {
    return { ok: false, problem: 'empty' };
  }
  if (text.length > MAX_URL_LENGTH) {
    return { ok: false, problem: 'too-long' };
  }
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return { ok: false, problem: 'invalid' };
  }
  if (url.protocol !== 'https:' || !url.hostname) {
    return { ok: false, problem: 'scheme' };
  }
  if (url.username || url.password) {
    return { ok: false, problem: 'credentials' };
  }
  // Normalized, so that one stylesheet is written, fetched and matched by one URL
  return url.href.length > MAX_URL_LENGTH
    ? { ok: false, problem: 'too-long' }
    : { ok: true, url: url.href };
}

/**
 * Whether an `@import` of the project names the stylesheet at `url`, a URL
 * `parseStylesheetUrl` gave, however the project spells it.
 */
export function importsStylesheetUrl(written: string, url: string): boolean {
  const text = written.trim();
  if (!/^(?:https:|\/\/)/i.test(text)) {
    return false;
  }
  try {
    return new URL(text, 'https://base.invalid/').href === url;
  } catch {
    return false;
  }
}

export const MAX_STYLESHEET_BYTES = 4 * 1024 * 1024;

export class StylesheetTooLargeError extends Error {
  constructor() {
    super(`The stylesheet is larger than ${MAX_STYLESHEET_BYTES} bytes`);
    this.name = 'StylesheetTooLargeError';
  }
}

/**
 * Reads the body of a response as text, giving up once it passes `maxBytes`:
 * the stylesheet comes from anywhere a project names, and its whole text is
 * scanned and kept for the page's lifetime.
 */
export async function readBoundedText(
  response: Response,
  maxBytes = MAX_STYLESHEET_BYTES,
): Promise<string> {
  if (Number(response.headers.get('content-length')) > maxBytes) {
    await response.body?.cancel();
    throw new StylesheetTooLargeError();
  }
  const reader = response.body?.getReader();
  if (!reader) {
    return '';
  }
  const decoder = new TextDecoder();
  let length = 0;
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > maxBytes) {
      await reader.cancel();
      throw new StylesheetTooLargeError();
    }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}
