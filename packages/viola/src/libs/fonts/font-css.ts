import {
  contentStartOf,
  detectEol,
  detectIndentUnit,
  findPrologueEnd,
  insertDeclaration,
  isMinified,
  normalizeDeclarationValue,
  removalRange,
  removeRule,
} from '../css/edit';
import { scanCssImports } from '../css/imports';
import {
  type CssBlock,
  type CssDeclaration,
  type CssDiagnostic,
  type CssRule,
  CssScanner,
  isSafeDeclarationValue,
} from '../css/scanner';
import { importsStylesheetUrl } from './stylesheet-url';

export type FontSrcEntry =
  | { kind: 'url'; url: string; format?: string; tech?: string }
  | { kind: 'local'; name: string };

export interface FontFaceDescriptor {
  /** Lower-cased. */
  name: string;
  value: string;
  /** Source range of the declaration. */
  start: number;
  end: number;
}

export interface FontFaceRule {
  /** Source range of the whole rule. */
  start: number;
  end: number;
  /** `undefined` when `font-family` is missing or not a single family name. */
  family: string | undefined;
  src: FontSrcEntry[];
  /** The sources CSS cannot parse, which `src` leaves out, without their hints. */
  ignoredSrc: FontSrcEntry[];
  /** The effective declaration of each descriptor, `font-family` and `src` included. */
  descriptors: Record<string, FontFaceDescriptor>;
}

export interface FontCssImport {
  url: string;
  /** Source range of the whole rule. */
  start: number;
  end: number;
  /** False for an `@import` that CSS ignores for where it stands. */
  effective: boolean;
}

export type FontCssDiagnostic =
  | CssDiagnostic
  /** A source of `src` that CSS cannot parse, left out of `src`. */
  | { code: 'invalid-font-src'; offset: number };

export interface FontCss {
  imports: FontCssImport[];
  /** Top-level `@font-face` rules in source order. */
  faces: FontFaceRule[];
  diagnostics: FontCssDiagnostic[];
}

export type FontCssEditErrorCode =
  | 'invalid-value'
  | 'not-found'
  | 'unsafe-edit';

export class FontCssEditError extends Error {
  readonly code: FontCssEditErrorCode;

  constructor(code: FontCssEditErrorCode) {
    super(`Cannot edit font CSS: ${code}`);
    this.name = 'FontCssEditError';
    this.code = code;
  }
}

interface FaceRule {
  rule: CssRule;
  block: CssBlock;
  declarations: CssDeclaration[];
}

interface Analysis {
  scanner: CssScanner;
  rules: CssRule[];
  faces: FaceRule[];
}

const DESCRIPTOR_NAME = /^[a-z][a-z-]*$/;
const IDENT = /^(?:[-\w\u0080-￿]|\\[\s\S])+$/;

function unescapeCss(text: string): string {
  return text.replace(
    /\\(?:([0-9a-fA-F]{1,6})(?:\r\n|[ \t\n\r\f])?|(\r\n|[\n\r\f])|([\s\S]))/g,
    (_, hex: string | undefined, newline: string | undefined, char = '') => {
      if (hex) {
        const code = Number.parseInt(hex, 16);
        const invalid =
          code === 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff);
        return invalid ? '�' : String.fromCodePoint(code);
      }
      return newline ? '' : char;
    },
  );
}

const isQuoted = (token: string) => token[0] === '"' || token[0] === "'";

function readQuoted(token: string): string {
  const body = token.endsWith(token[0]) && token.length > 1 ? -1 : undefined;
  return unescapeCss(token.slice(1, body));
}

/** A family name written as one string, or as identifiers separated by spaces. */
export function readFamilyName(value: string): string | undefined {
  const tokens = new CssScanner(value).scanValue();
  if (tokens.length === 1 && isQuoted(tokens[0])) {
    return readQuoted(tokens[0]) || undefined;
  }
  if (tokens.length > 0 && tokens.every((token) => IDENT.test(token))) {
    return tokens.map(unescapeCss).join(' ');
  }
}

function readFunction(token: string): { name: string; args: string } | null {
  const match = token.match(/^([-\w]+)\(([\s\S]*?)\)?$/);
  return match ? { name: match[1].toLowerCase(), args: match[2] } : null;
}

function readArgument(args: string): string {
  const tokens = new CssScanner(args).scanValue();
  return tokens.length === 1 && isQuoted(tokens[0])
    ? readQuoted(tokens[0])
    : tokens.map(unescapeCss).join(' ');
}

// CSS Fonts 4 `<font-tech>`
const FONT_TECHS = new Map(
  [
    'features-opentype',
    'features-aat',
    'features-graphite',
    'color-COLRv0',
    'color-COLRv1',
    'color-SVG',
    'color-sbix',
    'color-CBDT',
    'variations',
    'palettes',
    'incremental',
  ].map((tech) => [tech.toLowerCase(), tech]),
);

function readFontTech(args: string): string | undefined {
  const tokens = new CssScanner(args).scanValue();
  const techs: string[] = [];
  for (const [i, token] of tokens.entries()) {
    if (i % 2 === 1) {
      if (token !== ',') {
        return undefined;
      }
      continue;
    }
    const tech = IDENT.test(token)
      ? FONT_TECHS.get(unescapeCss(token).toLowerCase())
      : undefined;
    if (!tech) {
      return undefined;
    }
    techs.push(tech);
  }
  return tokens.length % 2 === 1 ? techs.join(', ') : undefined;
}

// CSS Fonts 4 `<font-format>` keywords
const FONT_FORMATS = new Set([
  'collection',
  'embedded-opentype',
  'opentype',
  'svg',
  'truetype',
  'woff',
  'woff2',
]);

function readFontFormat(args: string): string | undefined {
  const tokens = new CssScanner(args).scanValue();
  if (tokens.length !== 1) {
    return undefined;
  }
  const [token] = tokens;
  if (isQuoted(token)) {
    return readQuoted(token);
  }
  const format = IDENT.test(token) ? unescapeCss(token).toLowerCase() : '';
  return FONT_FORMATS.has(format) ? format : undefined;
}

/** Sources CSS cannot parse are left out, as a browser skips them. */
function readSrc(value: string): {
  entries: FontSrcEntry[];
  ignored: FontSrcEntry[];
} {
  const groups: string[][] = [[]];
  for (const token of new CssScanner(value).scanValue()) {
    if (token === ',') {
      groups.push([]);
    } else {
      groups.at(-1)?.push(token);
    }
  }
  const entries: FontSrcEntry[] = [];
  const ignored: FontSrcEntry[] = [];
  for (const [first, ...rest] of groups) {
    const fn = first ? readFunction(first) : null;
    if (fn?.name === 'local') {
      const entry: FontSrcEntry = {
        kind: 'local',
        name: readArgument(fn.args),
      };
      (rest.length > 0 ? ignored : entries).push(entry);
    } else if (fn?.name === 'url') {
      // An unquoted URL is a single token, not a sequence of values
      const raw = fn.args.trim();
      const url = isQuoted(raw) ? readArgument(raw) : unescapeCss(raw);
      const entry: FontSrcEntry = { kind: 'url', url };
      // `format()` then `tech()`, each at most once, and nothing else
      const hints = rest.map(readFunction);
      const [formatHint, techHint] =
        hints[0]?.name === 'format' ? hints : [undefined, ...hints];
      let valid =
        hints.length <= 2 &&
        hints.length === (formatHint ? 1 : 0) + (techHint ? 1 : 0) &&
        (!techHint || techHint.name === 'tech');
      if (valid && formatHint) {
        entry.format = readFontFormat(formatHint.args);
        valid = entry.format !== undefined;
      }
      if (valid && techHint) {
        entry.tech = readFontTech(techHint.args);
        valid = entry.tech !== undefined;
      }
      if (valid) {
        entries.push(entry);
      } else {
        ignored.push({ kind: 'url', url });
      }
    }
  }
  return { entries, ignored };
}

function analyze(css: string): Analysis {
  const scanner = new CssScanner(css);
  const rules = scanner.scanStylesheet();
  const faces: FaceRule[] = [];
  for (const rule of rules) {
    if (rule.atName === 'font-face' && rule.block) {
      const declarations = scanner
        .scanBlock(rule.block)
        .filter(
          (item): item is CssDeclaration =>
            item.type === 'declaration' && !item.malformed,
        );
      faces.push({ rule, block: rule.block, declarations });
    }
  }
  return { scanner, rules, faces };
}

// CSS ignores an `@import` that follows any rule but these
const mayPrecedeImport = (rule: CssRule) =>
  !rule.block && ['charset', 'import', 'layer'].includes(rule.atName ?? '');

function importPrologueEnd(rules: readonly CssRule[]): number {
  let end = 0;
  for (const rule of rules) {
    if (!mayPrecedeImport(rule) || !rule.terminated) {
      break;
    }
    end = rule.end;
  }
  return end;
}

/**
 * Reads the font rules of a stylesheet. Like the rest of the CSS handling it
 * is a tolerant scanner, since the CSS is often mid-edit; offsets refer to
 * `css` so that edits can patch it in place.
 */
export function scanFontCss(css: string): FontCss {
  const { scanner, rules, faces } = analyze(css);
  const firstOtherRule =
    rules.find((rule) => !mayPrecedeImport(rule))?.start ?? css.length;
  const imports = scanCssImports(css).map(({ specifier, start, end }) => ({
    url: specifier,
    start,
    end,
    effective: start < firstOtherRule,
  }));
  const diagnostics: FontCssDiagnostic[] = scanner.diagnostics;
  return {
    imports,
    faces: faces.map(({ rule, declarations }) => {
      const descriptors: Record<string, FontFaceDescriptor> = {};
      for (const declaration of declarations) {
        // `!important` voids a descriptor
        if (declaration.important) {
          continue;
        }
        const name = declaration.name.toLowerCase();
        descriptors[name] = {
          name,
          value: css.slice(declaration.valueStart, declaration.valueEnd),
          start: declaration.start,
          end: declaration.end,
        };
      }
      const family = descriptors['font-family'];
      const src = descriptors.src && readSrc(descriptors.src.value);
      if (src?.ignored.length) {
        diagnostics.push({
          code: 'invalid-font-src',
          offset: css.indexOf(':', descriptors.src.start) + 1,
        });
      }
      return {
        start: rule.start,
        end: rule.end,
        family: family ? readFamilyName(family.value) : undefined,
        src: src?.entries ?? [],
        ignoredSrc: src?.ignored ?? [],
        descriptors,
      };
    }),
    diagnostics,
  };
}

function quoteCssString(value: string): string {
  return `"${value.replace(/[\\"]/g, '\\$&').replace(/\r\n|[\n\r\f]/g, '\\a ')}"`;
}

export const serializeFontFamily = (family: string) =>
  quoteCssString(family.trim());

export function serializeFontSrc(entries: readonly FontSrcEntry[]): string {
  return entries
    .map((entry) => {
      if (entry.kind === 'local') {
        return `local(${quoteCssString(entry.name)})`;
      }
      const format = entry.format && ` format(${quoteCssString(entry.format)})`;
      // Written as it is, unlike the other values, since CSS takes no string here
      const tech = entry.tech && readFontTech(entry.tech);
      if (entry.tech && !tech) {
        throw new FontCssEditError('invalid-value');
      }
      return `url(${quoteCssString(entry.url)})${format || ''}${tech ? ` tech(${tech})` : ''}`;
    })
    .join(', ');
}

function assertDescriptor(name: string, value: string): string {
  if (!DESCRIPTOR_NAME.test(name) || !isSafeDeclarationValue(value)) {
    throw new FontCssEditError('invalid-value');
  }
  const text = normalizeDeclarationValue(value);
  if (text === '') {
    throw new FontCssEditError('invalid-value');
  }
  return text;
}

function findFace(
  css: string,
  at: number,
): { analysis: Analysis; face: FaceRule } {
  const analysis = analyze(css);
  const face = analysis.faces.find((it) => it.rule.start === at);
  if (!face) {
    throw new FontCssEditError('not-found');
  }
  return { analysis, face };
}

export interface FontFaceInput {
  family: string;
  src: readonly FontSrcEntry[];
  /** Other descriptors, such as `font-weight` or `unicode-range`. */
  descriptors?: Readonly<Record<string, string>>;
}

/** Appends an `@font-face` rule after the last one, or at the end. */
export function addFontFace(css: string, face: FontFaceInput): string {
  if (!face.family.trim() || face.src.length === 0) {
    throw new FontCssEditError('invalid-value');
  }
  const declarations = [
    ['font-family', serializeFontFamily(face.family)],
    ['src', serializeFontSrc(face.src)],
    ...Object.entries(face.descriptors ?? {}).filter(
      ([name]) => name !== 'font-family' && name !== 'src',
    ),
  ].map(([name, value]) => [name, assertDescriptor(name, value)]);

  const eol = detectEol(css);
  const minified = isMinified(css);
  let text: string;
  if (minified) {
    text = `@font-face{${declarations.map(([n, v]) => `${n}:${v}`).join(';')}}`;
  } else {
    const unit = detectIndentUnit(css);
    text = [
      '@font-face {',
      ...declarations.map(([name, value]) => `${unit}${name}: ${value};`),
      '}',
    ].join(eol);
  }

  const { faces } = analyze(css);
  const last = faces.at(-1);
  const at = Math.max(
    last ? last.rule.end : css.trimEnd().length,
    contentStartOf(css),
  );
  const head = css.slice(0, at);
  const tail = css.slice(at);
  let prefix = '';
  if (head.trim() !== '' && !minified) {
    prefix = last ? eol : eol + eol;
  }
  const suffix = tail === '' && !minified ? eol : '';
  const out = head + prefix + text + suffix + tail;

  const added = scanFontCss(out).faces.find(
    (it) => it.start === at + prefix.length,
  );
  if (added?.family !== face.family.trim()) {
    throw new FontCssEditError('unsafe-edit');
  }
  return out;
}

export interface FontFaceChanges {
  family?: string;
  src?: readonly FontSrcEntry[];
  /** `null` removes the descriptor. */
  descriptors?: Readonly<Record<string, string | null>>;
}

/**
 * Changes the descriptors of the `@font-face` rule that starts at `at`, in
 * place; the rest of the stylesheet stays as it is.
 */
export function updateFontFace(
  css: string,
  at: number,
  changes: FontFaceChanges,
): string {
  const edits: [string, string | null][] = [
    ...(changes.family !== undefined
      ? [['font-family', serializeFontFamily(changes.family)] as const]
      : []),
    ...(changes.src !== undefined
      ? [['src', serializeFontSrc(changes.src)] as const]
      : []),
    ...Object.entries(changes.descriptors ?? {}),
  ].map(([name, value]) => [
    name.toLowerCase(),
    value === null ? null : assertDescriptor(name.toLowerCase(), value),
  ]);

  let out = css;
  for (const [name, value] of edits) {
    const { analysis, face } = findFace(out, at);
    const matching = face.declarations.filter(
      (it) => it.name.toLowerCase() === name,
    );
    const earlier = value === null ? matching : matching.slice(0, -1);
    const last = value === null ? undefined : matching.at(-1);
    if (value !== null) {
      if (last) {
        const { valueStart, valueEnd } = last;
        const gap = valueStart === valueEnd && out[valueStart - 1] === ':';
        out = `${out.slice(0, valueStart)}${gap ? ' ' : ''}${value}${out.slice(valueEnd)}`;
      } else {
        out = insertDeclaration(
          out,
          analysis.scanner,
          face.rule,
          face.block,
          name,
          value,
        );
      }
    }
    // Back to front, so that the offsets of the others stay valid
    for (const declaration of earlier.toReversed()) {
      const { from, to } = removalRange(
        out,
        declaration.start,
        declaration.end,
      );
      out = out.slice(0, from) + out.slice(to);
    }
  }

  const updated = scanFontCss(out).faces.find((it) => it.start === at);
  const applied = edits.every(([name, value]) =>
    value === null
      ? !updated?.descriptors[name]
      : updated?.descriptors[name]?.value === value,
  );
  if (!applied) {
    throw new FontCssEditError('unsafe-edit');
  }
  return out;
}

export function removeFontFace(css: string, at: number): string {
  const { face } = findFace(css, at);
  return removeRule(css, face.rule.start, face.rule.end);
}

/**
 * Adds `@import url(…)` after the rules that may precede it, unless the
 * stylesheet already imports the URL.
 */
export function addStylesheetImport(css: string, url: string): string {
  if (
    scanFontCss(css).imports.some(
      (it) => it.effective && importsStylesheetUrl(it.url, url),
    )
  ) {
    return css;
  }
  const { rules } = analyze(css);
  const prologueEnd = importPrologueEnd(rules);
  const at = Math.max(
    prologueEnd || findPrologueEnd(css, []),
    contentStartOf(css),
  );
  const eol = detectEol(css);
  const head = css.slice(0, at);
  const tail = css.slice(at);
  const text = `@import url(${quoteCssString(url)});`;
  const minified = isMinified(css);
  const prefix = head.trim() === '' || minified ? '' : eol;
  let suffix = '';
  if (tail.trim() === '') {
    suffix = tail.includes('\n') ? '' : eol;
  } else if (head.trim() === '' && !minified) {
    suffix = /^[ \t]*\r?\n/.test(tail) ? eol : eol + eol;
  }
  const out = head + prefix + text + suffix + tail;

  if (!scanFontCss(out).imports.some((it) => it.effective && it.url === url)) {
    throw new FontCssEditError('unsafe-edit');
  }
  return out;
}

/** Points the `@import` that starts at `at` to `url`, keeping its conditions. */
export function setStylesheetImportUrl(
  css: string,
  at: number,
  url: string,
): string {
  const rule = scanCssImports(css).find((it) => it.start === at);
  if (!rule) {
    throw new FontCssEditError('not-found');
  }
  const asUrl = /^url\(/i.test(css.slice(rule.targetStart));
  const target = asUrl ? `url(${quoteCssString(url)})` : quoteCssString(url);
  const out =
    css.slice(0, rule.targetStart) + target + css.slice(rule.targetEnd);
  if (scanFontCss(out).imports.find((it) => it.start === at)?.url !== url) {
    throw new FontCssEditError('unsafe-edit');
  }
  return out;
}

export function removeStylesheetImport(css: string, at: number): string {
  const rule = scanCssImports(css).find((it) => it.start === at);
  if (!rule) {
    throw new FontCssEditError('not-found');
  }
  return removeRule(css, rule.start, rule.end);
}

/**
 * Swaps the `@font-face` rules that start at `a` and `b`, which changes which
 * wins where their ranges overlap. Whatever is between and around them stays.
 */
export function swapFontFaces(css: string, a: number, b: number): string {
  if (a === b) {
    return css;
  }
  const { faces } = analyze(css);
  const [first, second] = [a, b]
    .sort((x, y) => x - y)
    .map((at) => faces.find((it) => it.rule.start === at)?.rule);
  if (!first || !second) {
    throw new FontCssEditError('not-found');
  }
  return (
    css.slice(0, first.start) +
    css.slice(second.start, second.end) +
    css.slice(first.end, second.start) +
    css.slice(first.start, first.end) +
    css.slice(second.end)
  );
}
