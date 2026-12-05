/**
 * Labels of link reference definitions and footnote definitions, compared
 * loosely: markdown matches a label case-insensitively and with its
 * whitespace collapsed, and in a container a label can span lines that
 * start with `>`. Text that may use a label holds it compared so.
 */
export function looseLabel(text: string): string {
  return text
    .toLowerCase()
    .toUpperCase()
    .replace(/[\s>]+/g, '');
}

/** The label a definition opens with. */
export const LABEL_RE = /^ {0,3}\[((?:[^\]\\]|\\.)+)\]:/;
