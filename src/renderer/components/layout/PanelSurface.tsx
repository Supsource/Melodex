import type { HTMLAttributes } from 'react';

import { cn } from '@/lib/utils';

interface PanelSurfaceProps extends HTMLAttributes<HTMLDivElement> {
  tone?: 'default' | 'dock';
}

export function PanelSurface({
  className,
  tone = 'default',
  ...props
}: PanelSurfaceProps) {
  return (
    <div
      className={cn(
        'panel-surface flex h-full min-h-0 flex-col',
        tone === 'default' ? 'panel-glow rounded-[28px]' : 'panel-surface--dock rounded-[18px]',
        className
      )}
      {...props}
    />
  );
}
