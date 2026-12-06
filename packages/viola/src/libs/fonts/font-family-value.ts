import { CssScanner } from '../css/scanner';
import { readFamilyName, serializeFontFamily } from './font-css';

export const GENERIC_FONT_FAMILIES = [
  'serif',
  'sans-serif',
  'monospace',
  'cursive',
  'fantasy',
  'system-ui',
  'ui-serif',
  'ui-sans-serif',
  'ui-monospace',
  'ui-rounded',
  'math',
  'emoji',
  'fangsong',
] as const;

export type GenericFontFamily = (typeof GENERIC_FONT_FAMILIES)[number];

// `default` is reserved in every `<custom-ident>`, which each word of an unquoted name is
const RESERVED_WORDS = new Set([
  'inherit',
  'initial',
  'unset',
  'revert',
  'revert-layer',
  'default',
]);

const GENERIC_SET: ReadonlySet<string> = new Set(GENERIC_FONT_FAMILIES);

export const isGenericFontFamily = (name: string): name is GenericFontFamily =>
  GENERIC_SET.has(name.toLowerCase());

export interface FontFamilyEntry {
  kind: 'family' | 'generic';
  /** The family name unescaped and unquoted; a generic family in lower case. */
  name: string;
  /** The entry as written, which an unchanged entry is written back as. */
  source?: string;
}

export type FontFamilyValue =
  | { kind: 'list'; entries: FontFamilyEntry[] }
  /** Anything that is not a list of names, such as `var()`: edited as text. */
  | { kind: 'text' };

/** Splits at the commas that separate entries, not those inside strings, comments or functions. */
function splitEntries(value: string): string[] {
  const entries: string[] = [];
  let depth = 0;
  let start = 0;
  let i = 0;
  while (i < value.length) {
    const c = value[i];
    if (c === '\\') {
      i += 2;
    } else if (c === '"' || c === "'") {
      i++;
      while (i < value.length && value[i] !== c) {
        i += value[i] === '\\' ? 2 : 1;
      }
      i++;
    } else if (c === '/' && value[i + 1] === '*') {
      const close = value.indexOf('*/', i + 2);
      i = close < 0 ? value.length : close + 2;
    } else {
      if (c === '(' || c === '[' || c === '{') {
        depth++;
      } else if ((c === ')' || c === ']' || c === '}') && depth > 0) {
        depth--;
      } else if (c === ',' && depth === 0) {
        entries.push(value.slice(start, i));
        start = i + 1;
      }
      i++;
    }
  }
  entries.push(value.slice(start));
  return entries;
}

const IDENTIFIER_START = /^(?:--|-?(?:[A-Za-z_\u0080-\u{10ffff}]|\\[\s\S]))/u;

const isQuoted = (token: string) => token[0] === '"' || token[0] === "'";

const isClosedString = (token: string) => {
  if (token.length < 2 || !token.endsWith(token[0])) {
    return false;
  }
  const backslashes = token.slice(1, -1).match(/\\*$/)?.[0].length ?? 0;
  return backslashes % 2 === 0;
};

function readEntry(text: string): FontFamilyEntry | undefined {
  const tokens = new CssScanner(text).scanValue();
  if (tokens.length === 1 && !isQuoted(tokens[0])) {
    const keyword = tokens[0].toLowerCase();
    if (isGenericFontFamily(keyword)) {
      return { kind: 'generic', name: keyword, source: text };
    }
  }
  if (
    tokens.some((token) =>
      isQuoted(token)
        ? !isClosedString(token)
        : !IDENTIFIER_START.test(token) ||
          RESERVED_WORDS.has(token.toLowerCase()),
    )
  ) {
    return undefined;
  }
  const name = readFamilyName(text);
  return name === undefined
    ? undefined
    : { kind: 'family', name, source: text };
}

/**
 * Reads a `font-family` value as the list of names it falls back through.
 * Anything else, such as a `var()` or a CSS-wide keyword, makes the whole
 * value text, so that nothing in it is lost by editing it as a list.
 */
export function parseFontFamilyValue(value: string): FontFamilyValue {
  if (value.trim() === '') {
    return { kind: 'list', entries: [] };
  }
  const entries: FontFamilyEntry[] = [];
  for (const text of splitEntries(value)) {
    const entry = readEntry(text.trim());
    if (!entry) {
      return { kind: 'text' };
    }
    entries.push(entry);
  }
  return { kind: 'list', entries };
}

const IDENTIFIER =
  /^(?!-?\d)(?!--)-?[A-Za-z_\u0080-\u{10ffff}][-\w\u0080-\u{10ffff}]*$/u;

/** Whether `name` reads back as itself only when quoted. */
export function needsQuotes(name: string): boolean {
  const words = name.split(' ');
  if (words.length === 1 && isGenericFontFamily(name)) {
    return true;
  }
  return words.some(
    (word) => !IDENTIFIER.test(word) || RESERVED_WORDS.has(word.toLowerCase()),
  );
}

export function familyEntry(name: string): FontFamilyEntry {
  return { kind: 'family', name };
}

export function genericEntry(name: GenericFontFamily): FontFamilyEntry {
  return { kind: 'generic', name };
}

/**
 * Reads what was typed as one entry or more: a list as written in CSS, or
 * else a single name, quoted or not.
 */
export function readTypedEntries(text: string): FontFamilyEntry[] {
  const trimmed = text.trim();
  if (trimmed === '') {
    return [];
  }
  const parsed = parseFontFamilyValue(trimmed);
  if (parsed.kind === 'list') {
    return parsed.entries.map(({ source: _, ...entry }) => entry);
  }
  return [familyEntry(trimmed.replace(/\s+/g, ' '))];
}

export function serializeFontFamilyEntry(entry: FontFamilyEntry): string {
  if (entry.source !== undefined) {
    return entry.source;
  }
  if (entry.kind === 'generic' || !needsQuotes(entry.name)) {
    return entry.name;
  }
  return serializeFontFamily(entry.name);
}

/** Writes `entries` back, as `original` was written when none of them changed. */
export function serializeFontFamilyValue(
  entries: readonly FontFamilyEntry[],
  original?: string,
): string {
  const text = entries.map(serializeFontFamilyEntry).join(', ');
  if (original !== undefined) {
    const parsed = parseFontFamilyValue(original);
    if (
      parsed.kind === 'list' &&
      parsed.entries.map(serializeFontFamilyEntry).join(', ') === text
    ) {
      return original;
    }
  }
  return text;
}

export const fontFamilyKey = (name: string) => name.toLowerCase();
