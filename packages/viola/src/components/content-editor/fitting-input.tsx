import type { ComponentProps } from 'react';

import { Input } from '@v/ui/input';
import { cn } from '@v/ui/lib/utils';

/**
 * A field of a toolbar as wide as its text up to a limit. Without
 * `field-sizing` it keeps the default width. The minimum fits the longest
 * placeholder, so fields start out the same width whatever theirs says.
 */
export function FittingInput({
  className,
  ...props
}: ComponentProps<typeof Input>) {
  return (
    <Input
      className={cn(
        'h-7 w-auto min-w-[7.5em] max-w-40 px-2 field-sizing-content',
        className,
      )}
      {...props}
    />
  );
}
