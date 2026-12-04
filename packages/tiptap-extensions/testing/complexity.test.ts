import { describe, expect, it } from 'vitest';

import {
  assertSlope,
  type ComplexityDeclaration,
  type Failure,
  fitSlope,
  measureAlong,
  type Operation,
} from './complexity';

const growing = (power: number, factor = 3) =>
  [1, 2, 4, 8, 16, 32].map((scale) => ({
    scale,
    work: factor * scale ** power,
  }));

function declaring(
  order: ComplexityDeclaration['order'],
  fails?: Record<string, Failure>,
): ComplexityDeclaration {
  const operation: Operation = {
    name: 'Working',
    open: () => ({ run() {}, close() {} }),
  };
  return {
    operation,
    axis: { name: 'the size', subject: () => ({ markdown: '', edit: 1 }) },
    order,
    ...(fails && { fails }),
  };
}

describe('fitSlope', () => {
  it('is the power the work grows by', () => {
    expect(fitSlope(growing(0))).toBeCloseTo(0);
    expect(fitSlope(growing(1))).toBeCloseTo(1);
    expect(fitSlope(growing(2))).toBeCloseTo(2);
  });

  it('fits no work at all as constant', () => {
    expect(fitSlope(growing(1, 0))).toBe(0);
  });
});

describe('assertSlope', () => {
  it('passes work within the order', () => {
    expect(assertSlope(declaring('O(1)'), 'work', growing(0.2))).toBeCloseTo(
      0.2,
    );
    expect(() =>
      assertSlope(declaring('O(n)'), 'work', growing(1)),
    ).not.toThrow();
  });

  it('fails work beyond the order', () => {
    expect(() => assertSlope(declaring('O(1)'), 'work', growing(1))).toThrow(
      /no longer/,
    );
    expect(() => assertSlope(declaring('O(n)'), 'work', growing(2))).toThrow(
      /no longer/,
    );
  });

  it('requires work with a reason to go beyond the order', () => {
    const declaration = declaring('O(1)', {
      work: { now: 'O(n)', reason: 'it walks everything' },
    });
    expect(() => assertSlope(declaration, 'work', growing(1))).not.toThrow();
    expect(() => assertSlope(declaration, 'work', growing(0))).toThrow(
      /remove its `fails` reason/,
    );
    expect(() => assertSlope(declaration, 'other', growing(1))).toThrow(
      /no longer/,
    );
  });

  it('fails work with a reason beyond the order it grows by now', () => {
    const declaration = declaring('O(1)', {
      work: { now: 'O(n)', reason: 'it walks everything' },
    });
    expect(() => assertSlope(declaration, 'work', growing(2))).toThrow(
      /not even O\(n\) any more/,
    );
  });

  it('refuses a reason whose order the declaration already allows', () => {
    const declaration = declaring('O(n)', {
      work: { now: 'O(1)', reason: 'it walks everything' },
    });
    expect(() => assertSlope(declaration, 'work', growing(1.5))).toThrow(
      /the order already allows/,
    );
  });

  it('takes the declaration’s own largest slope', () => {
    const declaration = { ...declaring('O(1)'), maxSlope: 1.1 };
    expect(() => assertSlope(declaration, 'work', growing(1))).not.toThrow();
  });
});

describe('measureAlong', () => {
  it('measures each scale in a session of its own', async () => {
    const opened: number[] = [];
    const closed: number[] = [];
    const declaration: ComplexityDeclaration = {
      ...declaring('O(n)'),
      operation: {
        name: 'Working',
        open: ({ edit }) => {
          opened.push(edit);
          return { run() {}, close: () => closed.push(edit) };
        },
      },
      axis: {
        name: 'the size',
        subject: (scale) => ({ markdown: '', edit: scale }),
      },
    };
    let runs = 0;
    const points = await measureAlong(
      declaration,
      async () => ({ work: ++runs * 10 }),
      [1, 2, 4],
    );
    expect(points.get('work')).toEqual([
      { scale: 1, work: 10 },
      { scale: 2, work: 20 },
      { scale: 4, work: 30 },
    ]);
    expect(opened).toEqual([1, 2, 4]);
    expect(closed).toEqual([1, 2, 4]);
  });
});
