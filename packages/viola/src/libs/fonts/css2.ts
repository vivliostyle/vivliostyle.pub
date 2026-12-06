/**
 * The URL grammar of the Google Fonts CSS API v2. Other hosts serve the same
 * grammar, so the URL it is served at is always an argument.
 */

export type Css2AxisValue = number | { min: number; max: number };

export interface Css2Family {
  family: string;
  /** Axis tags, in the order of the values in each tuple. */
  axes: string[];
  /** One tuple per face, or per range of faces; none asks for the default face. */
  tuples: Css2AxisValue[][];
}

export interface Css2Request {
  families: Css2Family[];
  /** The `font-display` the faces get. */
  display?: string;
  /** Limits the faces to these characters, as for a sample. */
  text?: string;
}

const AXIS_TAG = /^[a-zA-Z0-9]{4}$/;
const NUMBER = /^-?(?:\d+\.?\d*|\.\d+)$/;

// The host rejects axes out of this order: registered (lower-case) axes
// first, then custom ones, each alphabetically.
function compareAxisTags(a: string, b: string): number {
  const custom = (tag: string) => (/^[A-Z]/.test(tag) ? 1 : 0);
  return custom(a) - custom(b) || (a < b ? -1 : a > b ? 1 : 0);
}

const lowerBound = (value: Css2AxisValue) =>
  typeof value === 'number' ? value : value.min;

function compareTuples(a: Css2AxisValue[], b: Css2AxisValue[]): number {
  for (let i = 0; i < a.length; i++) {
    const diff = lowerBound(a[i]) - lowerBound(b[i]);
    if (diff !== 0) {
      return diff;
    }
  }
  return 0;
}

const formatAxisValue = (value: Css2AxisValue) =>
  typeof value === 'number' ? String(value) : `${value.min}..${value.max}`;

function formatFamily({ family, axes, tuples }: Css2Family): string {
  const name = encodeURIComponent(family.trim()).replace(/%20/g, '+');
  if (axes.length === 0 || tuples.length === 0) {
    return name;
  }
  for (const tag of axes) {
    if (!AXIS_TAG.test(tag)) {
      throw new Error(`Invalid axis tag: ${tag}`);
    }
  }
  for (const tuple of tuples) {
    if (tuple.length !== axes.length) {
      throw new Error(`Expected ${axes.length} axis values in ${family}`);
    }
  }
  const order = axes
    .map((tag, index) => ({ tag, index }))
    .sort((a, b) => compareAxisTags(a.tag, b.tag));
  const formatted = tuples
    .map((tuple) => order.map(({ index }) => tuple[index]))
    .sort(compareTuples)
    .map((tuple) => tuple.map(formatAxisValue).join(','));
  const unique = [...new Set(formatted)];
  return `${name}:${order.map(({ tag }) => tag).join(',')}@${unique.join(';')}`;
}

export function buildCss2Url(endpoint: string, request: Css2Request): string {
  const params = request.families.map(
    (family) => `family=${formatFamily(family)}`,
  );
  if (request.display) {
    params.push(`display=${encodeURIComponent(request.display)}`);
  }
  if (request.text) {
    params.push(`text=${encodeURIComponent(request.text)}`);
  }
  const base = new URL(endpoint);
  return `${base.origin}${base.pathname}?${params.join('&')}`;
}

function parseAxisValue(text: string): Css2AxisValue | undefined {
  const [min, max, ...rest] = text.split('..');
  if (rest.length > 0 || !NUMBER.test(min)) {
    return;
  }
  if (max === undefined) {
    return Number(min);
  }
  return NUMBER.test(max) ? { min: Number(min), max: Number(max) } : undefined;
}

function parseFamily(spec: string): Css2Family | undefined {
  const [name, variants, ...rest] = spec.split(':');
  const family = name.trim();
  if (rest.length > 0 || !family) {
    return;
  }
  if (variants === undefined) {
    return { family, axes: [], tuples: [] };
  }
  const [axisList, tupleList, ...more] = variants.split('@');
  if (more.length > 0 || tupleList === undefined) {
    return;
  }
  const axes = axisList.split(',');
  if (!axes.every((tag) => AXIS_TAG.test(tag))) {
    return;
  }
  const tuples: Css2AxisValue[][] = [];
  for (const tupleText of tupleList.split(';')) {
    const tuple = tupleText.split(',').map(parseAxisValue);
    if (
      tuple.length !== axes.length ||
      tuple.some((value) => value === undefined)
    ) {
      return;
    }
    tuples.push(tuple as Css2AxisValue[]);
  }
  return { family, axes, tuples };
}

/**
 * Reads a stylesheet URL of the API served at `endpoint`. Returns `undefined`
 * for any other URL, including ones that do not follow the grammar.
 */
export function parseCss2Url(
  url: string,
  endpoint: string,
): Css2Request | undefined {
  const base = new URL(endpoint);
  let parsed: URL;
  try {
    // A protocol-relative URL is still a URL of the host; a relative one is a
    // project file.
    parsed = new URL(url.startsWith('//') ? `${base.protocol}${url}` : url);
  } catch {
    return;
  }
  if (parsed.origin !== base.origin || parsed.pathname !== base.pathname) {
    return;
  }
  const families: Css2Family[] = [];
  for (const spec of parsed.searchParams.getAll('family')) {
    const family = parseFamily(spec);
    if (!family) {
      return;
    }
    families.push(family);
  }
  if (families.length === 0) {
    return;
  }
  const display = parsed.searchParams.get('display') || undefined;
  const text = parsed.searchParams.get('text') || undefined;
  return {
    families,
    ...(display && { display }),
    ...(text && { text }),
  };
}

/**
 * The descriptors of the face a tuple asks for, as the host writes them in the
 * stylesheet. Axes without a descriptor of their own are left out.
 */
export function describeCss2Face(
  axes: readonly string[],
  tuple: readonly Css2AxisValue[] | undefined,
): { 'font-style': string; 'font-weight': string; 'font-stretch'?: string } {
  const axisValue = (tag: string) => {
    const index = axes.indexOf(tag);
    return index === -1 ? undefined : tuple?.[index];
  };
  const format = (value: Css2AxisValue, unit = '') =>
    typeof value === 'number'
      ? `${value}${unit}`
      : `${value.min}${unit} ${value.max}${unit}`;
  const ital = axisValue('ital');
  const wght = axisValue('wght');
  const wdth = axisValue('wdth');
  return {
    'font-style':
      ital !== undefined && lowerBound(ital) > 0 ? 'italic' : 'normal',
    'font-weight': wght === undefined ? '400' : format(wght),
    ...(wdth !== undefined && { 'font-stretch': format(wdth, '%') }),
  };
}
