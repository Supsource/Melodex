import type { HTMLAttributes } from 'react';

import { cn } from '@/lib/utils';

export function PanelSurface({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn('panel-surface panel-glow flex h-full min-h-0 flex-col rounded-[28px]', className)}
      {...props}
    />
  );
}
