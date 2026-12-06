import { type CssBlock, type CssRule, CssScanner } from './css-scanner';

const PROLOGUE_AT_RULES = new Set(['charset', 'import', 'namespace', 'layer']);

export function detectEol(css: string): string {
  return css.includes('\r\n') ? '\r\n' : '\n';
}

export function detectIndentUnit(css: string): string {
  if (/^\t/m.test(css)) {
    return '\t';
  }
  return /^ {4}\S/m.test(css) && !/^ {2}\S/m.test(css) ? '    ' : '  ';
}

export function isMinified(css: string): boolean {
  return /[{}]/.test(css) && !/[\r\n]|\s[{}]|[{}]\s/.test(css.trim());
}

// Nothing may be written or cut ahead of a byte order mark.
export function contentStartOf(css: string): number {
  return css.startsWith('\ufeff') ? 1 : 0;
}

export function lineStartOf(css: string, offset: number): number {
  return Math.max(css.lastIndexOf('\n', offset - 1) + 1, contentStartOf(css));
}

export function lineIndentOf(css: string, offset: number): string {
  return css.slice(lineStartOf(css, offset)).match(/^[ \t]*/)?.[0] ?? '';
}

/**
 * Range to cut for removing `[start, end)`: its whole lines when nothing else
 * shares them, otherwise the text and the inline whitespace that follows it.
 */
export function removalRange(
  css: string,
  start: number,
  end: number,
): { from: number; to: number; ownLines: boolean } {
  const lineStart = lineStartOf(css, start);
  let to = end;
  while (css[to] === ' ' || css[to] === '\t') {
    to++;
  }
  const eol = css.startsWith('\r\n', to) ? 2 : css[to] === '\n' ? 1 : 0;
  const ownLines =
    css.slice(lineStart, start).trim() === '' && (eol > 0 || to === css.length);
  return ownLines
    ? { from: lineStart, to: to + eol, ownLines }
    : { from: start, to, ownLines };
}

export function removeRule(css: string, start: number, end: number): string {
  let { from, to, ownLines } = removalRange(css, start, end);
  if (ownLines) {
    const blankBefore = css.slice(0, from).match(/(?:^|\n)([ \t]*\r?\n)$/);
    const blankAfter = css.slice(to).match(/^[ \t]*\r?\n/);
    // A rule is set off by blank lines; keep a single one where it stood.
    if (blankAfter && (from === contentStartOf(css) || blankBefore)) {
      to += blankAfter[0].length;
    } else if (blankBefore && css.slice(to).trim() === '') {
      from -= blankBefore[1].length;
    }
  }
  return css.slice(0, from) + css.slice(to);
}

/**
 * Appends `name: value` to the block of `rule`, in the layout the block
 * already has.
 */
export function insertDeclaration(
  css: string,
  scanner: CssScanner,
  rule: CssRule,
  block: CssBlock,
  name: string,
  value: string,
): string {
  const { open, close, closed } = block;
  const eol = detectEol(css);
  const content = css.slice(open + 1, close);
  const body = content.trimEnd();
  const items = scanner.scanBlock(block);
  const last = items.at(-1);
  const innerIndent = () => {
    for (const item of items.toReversed()) {
      const lead = css.slice(lineStartOf(css, item.start), item.start);
      if (lead.trim() === '') {
        return lead;
      }
    }
    return lineIndentOf(css, rule.start) + detectIndentUnit(css);
  };

  let at = open + 1 + body.length;
  let until = at;
  let text: string;
  if (content.includes('\n')) {
    text = `${eol}${innerIndent()}${name}: ${value};`;
  } else if (body === '') {
    if (content === '' && isMinified(css)) {
      text = `${name}:${value}`;
    } else {
      at = open + 1;
      until = close;
      text = `${eol}${innerIndent()}${name}: ${value};${eol}`;
      if (closed) {
        text += lineIndentOf(css, rule.start);
      }
    }
  } else if (content === content.trim()) {
    text = `${name}:${value}${last?.terminated === false ? '' : ';'}`;
  } else {
    text = ` ${name}: ${value};`;
  }
  const out = css.slice(0, at) + text + css.slice(until);
  return last && !last.terminated
    ? `${out.slice(0, last.end)};${out.slice(last.end)}`
    : out;
}

/**
 * Offset after the statements that must stay first in a stylesheet, or after
 * the leading comments that a blank line detaches from the first rule.
 */
export function findPrologueEnd(css: string, rules: CssRule[]): number {
  let end = 0;
  for (const rule of rules) {
    if (
      rule.atName === null ||
      rule.block ||
      !rule.terminated ||
      !PROLOGUE_AT_RULES.has(rule.atName)
    ) {
      break;
    }
    end = rule.end;
  }
  if (end > 0) {
    return end;
  }
  const leading = /\s*(\/\*[\s\S]*?\*\/)/y;
  for (let match = leading.exec(css); match; match = leading.exec(css)) {
    if (/^[ \t]*(\r?\n[ \t]*(\r?\n|$)|$)/.test(css.slice(leading.lastIndex))) {
      end = leading.lastIndex;
    }
  }
  return end;
}

/**
 * Start of the comment lines sitting directly above the rule at `start`, which
 * a rule inserted before it must not come between.
 */
export function findAttachedCommentStart(
  css: string,
  rules: CssRule[],
  start: number,
): number {
  const previousEnd = rules.findLast((rule) => rule.end <= start)?.end ?? 0;
  const gap = css.slice(previousEnd, start);
  // What shares the line of the previous rule belongs to that rule; after
  // that, only a blank line outside of comments detaches.
  let detached = previousEnd > 0 ? gap.length : 0;
  let sawEol = previousEnd === 0;
  const tokens = gap.matchAll(/\/\*[\s\S]*?\*\/|\n[ \t]*\r?\n|\n/g);
  for (const { 0: token, index } of tokens) {
    if (token[0] === '\n' && (!sawEol || token.length > 1)) {
      detached = index + token.length;
    }
    sawEol ||= token[0] === '\n';
  }
  return start - gap.slice(detached).trimStart().length;
}

/** A declaration value as the scanner reports it: without surrounding whitespace and comments. */
export function normalizeDeclarationValue(value: string): string {
  const scanner = new CssScanner(`{--x:${value}}`);
  const [rule] = scanner.scanStylesheet();
  const [declaration] = rule?.block ? scanner.scanBlock(rule.block) : [];
  return declaration?.type === 'declaration'
    ? scanner.css.slice(declaration.valueStart, declaration.valueEnd)
    : '';
}
