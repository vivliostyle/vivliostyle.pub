/**
 * Complexity declarations: how the work of an operation on the editor may
 * grow along one size axis, with every other size held fixed. The work is
 * measured at several scales of the axis, and the slope of a straight line
 * fitted to log(work) over log(scale) is how many powers of the size it
 * grows by. A slope compares the scales with each other, not with a number
 * of milliseconds, so it holds on any machine.
 */

/** In the size `n` along the declaration's axis. */
export type Order = 'O(1)' | 'O(n)' | 'O(n²)';

/**
 * The largest slope an order allows. A constant leaves room for the cost of
 * a bigger heap or cache, and linear catches quadratic growth well before
 * its slope reaches 2.
 */
export const DEFAULT_MAX_SLOPES: Readonly<Record<Order, number>> = {
  'O(1)': 0.3,
  'O(n)': 1.3,
  'O(n²)': 2.3,
};

export const DEFAULT_SCALES: readonly number[] = [1, 2, 4, 8, 16, 32];

/** What an operation is given at one scale of an axis. */
export interface Subject {
  /** The markdown the document is loaded from. */
  markdown: string;
  /** How many units of its edit the operation makes. */
  edit: number;
}

export interface Axis {
  name: string;
  /** The subject at a scale, holding every size but this axis's fixed. */
  subject(scale: number): Subject;
}

/** An editor open on a subject, ready to run an operation again and again. */
export interface Session {
  /** Brings the editor to where a run starts. It is not measured. */
  prepare?(): void | Promise<void>;
  run(): void | Promise<void>;
  close(): void;
}

export interface Operation {
  name: string;
  open(subject: Subject): Session | Promise<Session>;
}

export interface ComplexityDeclaration {
  operation: Operation;
  axis: Axis;
  order: Order;
  /** Overrides the largest slope the order allows. */
  maxSlope?: number;
  /**
   * Why the editor does not meet the order yet, by the metric that shows it.
   * Such a metric then has to grow faster than the order allows, so that
   * the reason is removed once a change makes the editor meet it.
   */
  fails?: Readonly<Record<string, Failure>>;
}

export interface Failure {
  reason: string;
  /**
   * The order the metric grows by now. It must not grow faster either, so
   * that a metric that misses its order does not go on to get worse unseen.
   */
  now: Order;
}

/** Runs one prepared session and returns its work by metric. */
export type Measure = (session: Session) => Promise<Record<string, number>>;

export interface Point {
  scale: number;
  work: number;
}

export function describeDeclaration(
  declaration: ComplexityDeclaration,
): string {
  const { operation, axis, order } = declaration;
  return `${operation.name} is ${order} in ${axis.name}`;
}

/**
 * The least-squares slope of log(work) over log(scale). Work below one unit
 * counts as one, so that doing nothing at all fits as constant.
 */
export function fitSlope(points: readonly Point[]): number {
  if (points.length < 2) {
    throw new Error('A slope needs at least two points');
  }
  const xs = points.map((point) => Math.log(point.scale));
  const ys = points.map((point) => Math.log(Math.max(point.work, 1)));
  const mean = (values: number[]) =>
    values.reduce((sum, value) => sum + value, 0) / values.length;
  const meanX = mean(xs);
  const meanY = mean(ys);
  let covariance = 0;
  let variance = 0;
  for (const [index, x] of xs.entries()) {
    covariance += (x - meanX) * ((ys[index] ?? 0) - meanY);
    variance += (x - meanX) ** 2;
  }
  return covariance / variance;
}

/** Measures every scale of the declaration's axis in a session of its own. */
export async function measureAlong(
  declaration: ComplexityDeclaration,
  measure: Measure,
  scales: readonly number[] = DEFAULT_SCALES,
): Promise<Map<string, Point[]>> {
  const points = new Map<string, Point[]>();
  for (const scale of scales) {
    const session = await declaration.operation.open(
      declaration.axis.subject(scale),
    );
    try {
      for (const [metric, work] of Object.entries(await measure(session))) {
        points.set(metric, [...(points.get(metric) ?? []), { scale, work }]);
      }
    } finally {
      session.close();
    }
  }
  return points;
}

function formatPoints(points: readonly Point[]): string {
  return points
    .map(({ scale, work }) => `×${scale}: ${Number(work.toPrecision(4))}`)
    .join(', ');
}

/**
 * Throws unless the slope agrees with the declaration's `fails` reason for
 * the metric: within the order without one, beyond it with one, and then
 * within the order it grows by now.
 */
export function assertSlope(
  declaration: ComplexityDeclaration,
  metric: string,
  points: readonly Point[],
  maxSlopes: Readonly<Record<Order, number>> = DEFAULT_MAX_SLOPES,
): number {
  const slope = fitSlope(points);
  const max = declaration.maxSlope ?? maxSlopes[declaration.order];
  const failure = declaration.fails?.[metric];
  const within = slope < max;
  const detail = `${metric} grows with slope ${slope.toFixed(2)} (allowed below ${max}): ${formatPoints(points)}`;
  if (!failure) {
    if (!within) {
      throw new Error(
        `${describeDeclaration(declaration)} no longer. ${detail}`,
      );
    }
    return slope;
  }
  const nowMax = maxSlopes[failure.now];
  if (nowMax <= max) {
    throw new Error(
      `The \`fails\` reason for ${metric} of "${describeDeclaration(declaration)}" says it is ${failure.now} now, which the order already allows`,
    );
  }
  if (within) {
    throw new Error(
      `${describeDeclaration(declaration)} now, so remove its \`fails\` reason for ${metric} (${failure.reason}). ${detail}`,
    );
  }
  if (slope >= nowMax) {
    throw new Error(
      `${metric} of "${describeDeclaration(declaration)}" is not even ${failure.now} any more (${failure.reason}): it grows with slope ${slope.toFixed(2)} (allowed below ${nowMax}): ${formatPoints(points)}`,
    );
  }
  return slope;
}
