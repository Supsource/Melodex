import { forwardRef, type InputHTMLAttributes } from 'react';

import { cn } from '@/lib/utils';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { className, type = 'text', ...props },
  ref
) {
  return (
    <input
      type={type}
      ref={ref}
      className={cn(
        'flex w-full rounded-none border border-white/8 bg-white/[0.03] px-3 py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground/80 focus-visible:border-white/25',
        className
      )}
      {...props}
    />
  );
});

