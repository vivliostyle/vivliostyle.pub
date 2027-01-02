import { CssScanner } from '../css/scanner';
import { parseUnicodeRange } from './unicode-range';

const tokensOf = (value: string) =>
  new CssScanner(value).scanValue().map((it) => it.toLowerCase());

const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/;
const PERCENTAGE = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)%$/;
const ANGLE = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(deg|grad|rad|turn)$/;

const ANGLE_IN_DEGREES = { deg: 1, grad: 0.9, rad: 180 / Math.PI, turn: 360 };

export type DescriptorRange = readonly [number, number];

function readRange(
  tokens: readonly string[],
  read: (token: string) => number | undefined,
): DescriptorRange | undefined {
  if (tokens.length === 0 || tokens.length > 2) {
    return;
  }
  const values = tokens.map(read);
  if (values.some((it) => it === undefined)) {
    return;
  }
  const [low, high = low] = values as number[];
  // A reversed range is taken as if it were written the other way round
  return low <= high ? [low, high] : [high, low];
}

function readWeight(token: string): number | undefined {
  if (token === 'normal') return 400;
  if (token === 'bold') return 700;
  if (!NUMBER.test(token)) return;
  const value = Number(token);
  return value >= 1 && value <= 1000 ? value : undefined;
}

/** `font-weight` of `@font-face`: `auto`, or the weights the face covers. */
export function parseFontWeight(
  value: string,
): 'auto' | DescriptorRange | undefined {
  const tokens = tokensOf(value);
  if (tokens.length === 1 && tokens[0] === 'auto') {
    return 'auto';
  }
  return readRange(tokens, readWeight);
}

const STRETCH_KEYWORDS: Record<string, number> = {
  'ultra-condensed': 50,
  'extra-condensed': 62.5,
  condensed: 75,
  'semi-condensed': 87.5,
  normal: 100,
  'semi-expanded': 112.5,
  expanded: 125,
  'extra-expanded': 150,
  'ultra-expanded': 200,
};

export const FONT_STRETCH_KEYWORDS = Object.keys(STRETCH_KEYWORDS);

function readStretch(token: string): number | undefined {
  if (token in STRETCH_KEYWORDS) {
    return STRETCH_KEYWORDS[token];
  }
  const match = token.match(PERCENTAGE);
  const value = match ? Number(match[1]) : Number.NaN;
  return value >= 0 ? value : undefined;
}

/** `font-stretch` of `@font-face`, in percentages of the normal width. */
export function parseFontStretch(
  value: string,
): 'auto' | DescriptorRange | undefined {
  const tokens = tokensOf(value);
  if (tokens.length === 1 && tokens[0] === 'auto') {
    return 'auto';
  }
  return readRange(tokens, readStretch);
}

export type FontStyleDescriptor =
  | { kind: 'auto' | 'normal' | 'italic' }
  /** Angles in degrees. */
  | { kind: 'oblique'; angles: DescriptorRange };

const DEFAULT_OBLIQUE_ANGLE = 14;

function readAngle(token: string): number | undefined {
  const match = token.match(ANGLE);
  if (!match) {
    return;
  }
  const degrees =
    Number(match[1]) *
    ANGLE_IN_DEGREES[match[2] as keyof typeof ANGLE_IN_DEGREES];
  return degrees >= -90 && degrees <= 90 ? degrees : undefined;
}

export function parseFontStyle(value: string): FontStyleDescriptor | undefined {
  const [keyword, ...angles] = tokensOf(value);
  if (angles.length === 0) {
    if (keyword === 'auto' || keyword === 'normal' || keyword === 'italic') {
      return { kind: keyword };
    }
    if (keyword === 'oblique') {
      return {
        kind: 'oblique',
        angles: [DEFAULT_OBLIQUE_ANGLE, DEFAULT_OBLIQUE_ANGLE],
      };
    }
    return;
  }
  const range = keyword === 'oblique' && readRange(angles, readAngle);
  return range ? { kind: 'oblique', angles: range } : undefined;
}

export const FONT_DISPLAY_VALUES = [
  'auto',
  'block',
  'swap',
  'fallback',
  'optional',
] as const;

export function parseFontDisplay(
  value: string,
): (typeof FONT_DISPLAY_VALUES)[number] | undefined {
  const tokens = tokensOf(value);
  return tokens.length === 1
    ? FONT_DISPLAY_VALUES.find((it) => it === tokens[0])
    : undefined;
}

const PARSERS: Record<string, (value: string) => unknown> = {
  'font-weight': parseFontWeight,
  'font-style': parseFontStyle,
  'font-stretch': parseFontStretch,
  'font-display': parseFontDisplay,
  'unicode-range': parseUnicodeRange,
};

/**
 * Whether CSS reads `value` for the descriptor `name`; `undefined` for a
 * descriptor whose grammar is not known here.
 */
export function isValidDescriptorValue(
  name: string,
  value: string,
): boolean | undefined {
  const parse = PARSERS[name];
  return parse ? parse(value) !== undefined : undefined;
}

const formatRange = ([low, high]: DescriptorRange, unit = '') =>
  low === high ? `${low}${unit}` : `${low}${unit} ${high}${unit}`;

/**
 * What the descriptors that match a face to text come to, `unicode-range`
 * aside: faces of a family with the same key make one composite. A value CSS
 * drops counts as absent, and an absent one as `normal`.
 */
export function selectionKeyOf(
  descriptors: Readonly<Record<string, string>>,
): string {
  const weight = parseFontWeight(descriptors['font-weight'] ?? '') ?? [
    400, 400,
  ];
  const stretch = parseFontStretch(descriptors['font-stretch'] ?? '') ?? [
    100, 100,
  ];
  const style = parseFontStyle(descriptors['font-style'] ?? '') ?? {
    kind: 'normal',
  };
  return [
    weight === 'auto' ? weight : formatRange(weight),
    style.kind === 'oblique'
      ? `oblique ${formatRange(style.angles, 'deg')}`
      : style.kind,
    stretch === 'auto' ? stretch : formatRange(stretch, '%'),
  ].join(' / ');
}
