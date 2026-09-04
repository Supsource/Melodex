import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-none border text-[11px] font-medium transition-colors outline-none disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        default:
          'border-[#3f7fd4] bg-[#4d9bff] text-[#08101b] shadow-none hover:bg-[#5fa8ff]',
        secondary: 'border-white/10 bg-white/[0.04] text-foreground shadow-none hover:bg-white/[0.08]',
        ghost: 'border-transparent bg-transparent text-muted-foreground hover:bg-white/[0.04] hover:text-foreground'
      },
      size: {
        default: 'h-7 px-2.5',
        sm: 'h-6 px-2 text-[10px]',
        lg: 'h-8 px-3 text-[11px]'
      }
    },
    defaultVariants: {
      variant: 'default',
      size: 'default'
    }
  }
);

export interface ButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, size, variant, ...props },
  ref
) {
  return (
    <button
      ref={ref}
      className={cn(buttonVariants({ className, size, variant }))}
      {...props}
    />
  );
});
