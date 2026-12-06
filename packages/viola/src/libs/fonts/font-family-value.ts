import { CssScanner } from '../css/scanner';
import { readFamilyName, serializeFontFamily } from './font-css';

const GENERIC_FONT_FAMILIES = new Set([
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
]);

const CSS_WIDE_KEYWORDS = new Set([
  'inherit',
  'initial',
  'unset',
  'revert',
  'revert-layer',
]);

// `default` is reserved in every `<custom-ident>`, which each word of an unquoted name is
const RESERVED_WORDS = new Set([...CSS_WIDE_KEYWORDS, 'default']);

const isKeyword = (word: string) => {
  const lower = word.toLowerCase();
  return GENERIC_FONT_FAMILIES.has(lower) || CSS_WIDE_KEYWORDS.has(lower);
};

export interface FontFamilyName {
  kind: 'family';
  /** The family name unescaped and unquoted. */
  name: string;
  /** The entry as written, which an unchanged entry is written back as. */
  source?: string;
}

/** CSS that names no family, such as a generic family, a CSS-wide keyword or `var()`. */
export interface FontFamilyCssValue {
  kind: 'value';
  text: string;
}

export type FontFamilyEntry = FontFamilyName | FontFamilyCssValue;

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
  return entries.map((entry) => entry.trim()).filter((entry) => entry !== '');
}

const IDENTIFIER_START = /^(?:--|-?(?:[A-Za-z_\u0080-\u{10ffff}]|\\[\s\S]))/u;

const FUNCTION = /^[-\w\u0080-\u{10ffff}]+\(/u;

const isQuoted = (token: string) => token[0] === '"' || token[0] === "'";

const isClosedString = (token: string) => {
  if (token.length < 2 || !token.endsWith(token[0])) {
    return false;
  }
  const backslashes = token.slice(1, -1).match(/\\*$/)?.[0].length ?? 0;
  return backslashes % 2 === 0;
};

/** Reads a family name that CSS reads as one, or nothing. */
function readValidName(text: string, tokens: string[]): string | undefined {
  const valid = tokens.every((token) =>
    isQuoted(token)
      ? isClosedString(token)
      : IDENTIFIER_START.test(token) &&
        !RESERVED_WORDS.has(token.toLowerCase()),
  );
  if (!valid || (tokens.length === 1 && isKeyword(tokens[0]))) {
    return;
  }
  return readFamilyName(text);
}

function readEntry(text: string): FontFamilyEntry {
  const name = readValidName(text, new CssScanner(text).scanValue());
  return name === undefined
    ? { kind: 'value', text }
    : { kind: 'family', name, source: text };
}

/**
 * Reads a `font-family` value as the list it falls back through. Entries
 * that name no family, valid or not, are kept as CSS, so that nothing in
 * the value is lost by editing it.
 */
export function parseFontFamilyValue(value: string): FontFamilyEntry[] {
  return splitEntries(value).map(readEntry);
}

function readTypedEntry(text: string): FontFamilyEntry {
  const tokens = new CssScanner(text).scanValue();
  const isCss =
    (tokens.length === 1 && !isQuoted(tokens[0]) && isKeyword(tokens[0])) ||
    tokens.some((token) => !isQuoted(token) && FUNCTION.test(token));
  if (isCss) {
    return { kind: 'value', text };
  }
  return familyEntry(readValidName(text, tokens) ?? text.replace(/\s+/g, ' '));
}

/**
 * Reads what was typed as one entry or more, separated by commas. An entry
 * is CSS where it is a keyword or calls a function, and a family name
 * otherwise, even where CSS would not read it as one unquoted.
 */
export function readTypedEntries(text: string): FontFamilyEntry[] {
  return splitEntries(text).map(readTypedEntry);
}

const IDENTIFIER =
  /^(?!-?\d)(?!--)-?[A-Za-z_\u0080-\u{10ffff}][-\w\u0080-\u{10ffff}]*$/u;

/** Whether `name` reads back as itself only when quoted. */
export function needsQuotes(name: string): boolean {
  const words = name.split(' ');
  if (words.length === 1 && isKeyword(name)) {
    return true;
  }
  return words.some(
    (word) => !IDENTIFIER.test(word) || RESERVED_WORDS.has(word.toLowerCase()),
  );
}

export function familyEntry(name: string): FontFamilyName {
  return { kind: 'family', name };
}

export function serializeFontFamilyEntry(entry: FontFamilyEntry): string {
  if (entry.kind === 'value') {
    return entry.text;
  }
  if (entry.source !== undefined) {
    return entry.source;
  }
  return needsQuotes(entry.name) ? serializeFontFamily(entry.name) : entry.name;
}

/** Writes `entries` back, as `original` was written when none of them changed. */
export function serializeFontFamilyValue(
  entries: readonly FontFamilyEntry[],
  original?: string,
): string {
  const text = entries.map(serializeFontFamilyEntry).join(', ');
  if (
    original !== undefined &&
    parseFontFamilyValue(original).map(serializeFontFamilyEntry).join(', ') ===
      text
  ) {
    return original;
  }
  return text;
}

export const fontFamilyKey = (name: string) => name.toLowerCase();

/**
 * Tells entries apart as CSS does: names and keywords ignore case, but the
 * rest of a value, such as the name of a custom property, does not.
 */
export const fontFamilyEntryKey = (entry: FontFamilyEntry) => {
  if (entry.kind === 'family') {
    return `family:${fontFamilyKey(entry.name)}`;
  }
  const text = entry.text.replace(/\s+/g, ' ');
  return `value:${isKeyword(text) ? text.toLowerCase() : text}`;
};
