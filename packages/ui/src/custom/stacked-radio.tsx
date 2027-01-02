'use client';

import * as RadioGroupPrimitive from '@radix-ui/react-radio-group';
import type * as React from 'react';

import { Loader2 } from '../icon';
import { Label } from '../label';
import { cn } from '../lib/utils';
import { RadioGroupItem } from '../radio';

export function StackedRadioGroup({
  className,
  ...props
}: React.ComponentProps<typeof RadioGroupPrimitive.Root>) {
  return (
    <RadioGroupPrimitive.Root
      data-slot="radio-group"
      className={cn('grid gap-2', className)}
      {...props}
    />
  );
}

export function StackedRadioGroupItem({
  className,
  children,
  isLoading,
  media,
  ...props
}: React.ComponentProps<typeof RadioGroupPrimitive.Item> & {
  isLoading?: boolean;
  /** Shown above the radio button and its text, such as a thumbnail. */
  media?: React.ReactNode;
}) {
  return (
    <Label
      className={cn(
        'cursor-pointer rounded-md transition-colors px-4 py-3 border border-input bg-background text-sm hover:bg-accent hover:text-accent-foreground has-checked:border-accent-foreground',
        media && 'flex-wrap content-start gap-y-3',
        className,
      )}
    >
      {media && <div className="w-full">{media}</div>}
      {isLoading && (
        <span className="size-4 shrink-0 *:size-full">
          <Loader2
            className="animate-spin stroke-foreground"
            strokeWidth={2.5}
            aria-hidden="true"
          />
        </span>
      )}
      <RadioGroupItem className={cn(isLoading && 'hidden')} {...props} />
      <div className={cn('grid gap-1', media && 'min-w-0 flex-1')}>
        {children}
      </div>
    </Label>
  );
}
