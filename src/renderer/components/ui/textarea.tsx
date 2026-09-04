import { forwardRef, type TextareaHTMLAttributes } from 'react';

import { cn } from '@/lib/utils';

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { className, ...props },
  ref
) {
  return (
    <textarea
      ref={ref}
      className={cn(
        'flex min-h-[96px] w-full resize-none rounded-none border border-white/8 bg-white/[0.03] px-3 py-3 text-sm text-foreground outline-none placeholder:text-muted-foreground/80 focus-visible:border-white/25',
        className
      )}
      {...props}
    />
  );
});
