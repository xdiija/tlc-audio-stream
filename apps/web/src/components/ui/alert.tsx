import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

/** A message the page shows after an action: `role="alert"` for errors, `status` otherwise. */
export function Alert({
  className,
  tone = 'info',
  ...props
}: ComponentProps<'div'> & { tone?: 'info' | 'error' }) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn(
        'rounded-md border px-4 py-3 text-sm',
        tone === 'error'
          ? 'border-destructive/60 text-destructive'
          : 'border-primary/50 text-foreground',
        className,
      )}
      {...props}
    />
  );
}
